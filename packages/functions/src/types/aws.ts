export interface HttpEvent {
  body: string | null;
  headers?: Record<string, string | undefined> | null;
  queryStringParameters?: Record<string, string | undefined> | null;
}

export interface HttpResult {
  statusCode: number;
  body: string;
  headers?: Record<string, string>;
}

export interface EventBridgeEnvelope<TDetail = Record<string, unknown>> {
  [key: string]: unknown;
  detail?: TDetail;
  "detail-type"?: string;
  detailType?: string;
}
