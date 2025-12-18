import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import type { EventBridgeEnvelope } from "../types/aws";

const documentClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const eventsTableName = process.env.EVENTS_TABLE_NAME;

if (!eventsTableName) {
  throw new Error("EVENTS_TABLE_NAME is not configured");
}

export async function handler(event: EventBridgeEnvelope<Record<string, unknown>>) {
  const detailType = (event["detail-type"] ?? event.detailType) as string | undefined;
  if (!detailType) {
    console.warn("Received event without detail-type", event);
    return;
  }

  await documentClient.send(
    new UpdateCommand({
      TableName: eventsTableName,
      Key: {
        pk: `STATS#${detailType}`,
        sk: "SUMMARY",
      },
      UpdateExpression: "SET #count = if_not_exists(#count, :zero) + :inc, lastEventAt = :timestamp",
      ExpressionAttributeNames: {
        "#count": "count",
      },
      ExpressionAttributeValues: {
        ":zero": 0,
        ":inc": 1,
        ":timestamp": new Date().toISOString(),
      },
    })
  );
}
