import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { requireUser } from "../auth/client";
import type { HttpEvent, HttpResult } from "../types/aws";
const documentClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const eventsTableName = process.env.EVENTS_TABLE_NAME;

if (!eventsTableName) {
  throw new Error("EVENTS_TABLE_NAME is not configured");
}

export async function handler(event: HttpEvent): Promise<HttpResult> {
  await requireUser(event);

  const eventType = event.queryStringParameters?.type;
  if (!eventType) {
    return { statusCode: 400, body: JSON.stringify({ message: "Query parameter 'type' is required" }) };
  }

  const limit = Number(event.queryStringParameters?.limit ?? 25);

  const response = await documentClient.send(
    new QueryCommand({
      TableName: eventsTableName,
      KeyConditionExpression: "#pk = :pk",
      ExpressionAttributeNames: {
        "#pk": "pk",
      },
      ExpressionAttributeValues: {
        ":pk": `EVENT#${eventType}`,
      },
      Limit: Number.isNaN(limit) ? 25 : Math.min(limit, 100),
      ScanIndexForward: false,
    })
  );

  return {
    statusCode: 200,
    body: JSON.stringify(response.Items ?? []),
  };
}
