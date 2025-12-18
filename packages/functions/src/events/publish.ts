import { EventBridgeClient, PutEventsCommand } from "@aws-sdk/client-eventbridge";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";
import { randomUUID } from "node:crypto";
import { requireUser } from "../auth/client";
import type { HttpEvent, HttpResult } from "../types/aws";
const eventBridge = new EventBridgeClient({});
const documentClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const eventsTableName = process.env.EVENTS_TABLE_NAME;
const busName = process.env.EVENT_BUS_NAME;

if (!eventsTableName) {
  throw new Error("EVENTS_TABLE_NAME is not configured");
}

if (!busName) {
  throw new Error("EVENT_BUS_NAME is not configured");
}

interface PublishBody {
  type?: string;
  detail?: Record<string, unknown>;
  source?: string;
  metadata?: Record<string, unknown>;
}

export async function handler(event: HttpEvent): Promise<HttpResult> {
  if (!event.body) {
    return { statusCode: 400, body: JSON.stringify({ message: "Missing body" }) };
  }

  let payload: PublishBody;
  try {
    payload = JSON.parse(event.body) as PublishBody;
  } catch {
    return { statusCode: 400, body: JSON.stringify({ message: "Body must be valid JSON" }) };
  }

  if (!payload.type || typeof payload.type !== "string") {
    return { statusCode: 422, body: JSON.stringify({ message: "'type' is required" }) };
  }

  const detail = payload.detail ?? {};
  const source = payload.source ?? "winter-portal";
  const timestamp = new Date().toISOString();
  const id = randomUUID();

  let verified;
  try {
    verified = await requireUser(event);
  } catch (error) {
    return {
      statusCode: 401,
      body: JSON.stringify({ message: "Unauthorized", detail: error instanceof Error ? error.message : "authorization failed" }),
    };
  }

  await documentClient.send(
    new PutCommand({
      TableName: eventsTableName,
      Item: {
        pk: `EVENT#${payload.type}`,
        sk: id,
        type: payload.type,
        createdAt: timestamp,
        detail,
        source,
        metadata: {
          ...(payload.metadata ?? {}),
          actor: verified.subject.properties,
        },
      },
    })
  );

  await eventBridge.send(
    new PutEventsCommand({
      Entries: [
        {
          EventBusName: busName,
          Source: source,
          DetailType: payload.type,
          Detail: JSON.stringify({
            ...detail,
            eventId: id,
            createdAt: timestamp,
            metadata: {
              ...(payload.metadata ?? {}),
              actor: verified.subject.properties,
            },
          }),
        },
      ],
    })
  );

  return {
    statusCode: 202,
    body: JSON.stringify({ id, createdAt: timestamp }),
  };
}
