import { issuer } from "@aryalabs/openauth";
import { GithubProvider } from "@aryalabs/openauth/provider/github";
import { PasswordProvider } from "@aryalabs/openauth/provider/password";
import { PasswordUI } from "@aryalabs/openauth/ui/password";
import { DynamoStorage } from "@aryalabs/openauth/storage/dynamo";
import { handle } from "hono/aws-lambda";
import { randomUUID } from "node:crypto";
import { subjects } from "./subjects";

const table = process.env.OPENAUTH_TABLE_NAME;
if (!table) {
  throw new Error("OPENAUTH_TABLE_NAME is not configured");
}

const storage = DynamoStorage({
  table,
});

function getEnv(name: string) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not configured`);
  }
  return value;
}

const app = issuer({
  storage,
  subjects,
  origin: process.env.PORTAL_URL ?? "http://localhost:5173",
  providers: {
    github: GithubProvider({
      clientID: getEnv("GITHUB_CLIENT_ID"),
      clientSecret: getEnv("GITHUB_CLIENT_SECRET"),
      scopes: ["read:user", "user:email"],
    }),
    password: PasswordProvider(
      PasswordUI({
        sendCode: async (email, code) => {
          console.log(`Password verification code for ${email}: ${code}`);
        },
      })
    ),
  },
  async success(ctx, value) {
    const email = value.email ?? value.tokenset?.id?.email ?? "anonymous@winter-portal";
    const userId =
      value.subject?.properties?.userId ??
      value.tokenset?.id?.sub ??
      value.tokenset?.id?.userId ??
      randomUUID();
    return ctx.subject("portalUser", {
      userId,
      email,
    });
  },
});

const stagePrefix = process.env.STAGE_PREFIX ? `/${process.env.STAGE_PREFIX.replace(/^\//, "")}` : "";
const baseHandler = handle(app);

export const handler = async (event: Parameters<typeof baseHandler>[0], context: Parameters<typeof baseHandler>[1]) => {
  let requestEvent = event;

  if (stagePrefix && typeof requestEvent.rawPath === "string" && requestEvent.rawPath.startsWith(stagePrefix)) {
    const strippedPath = requestEvent.rawPath.slice(stagePrefix.length) || "/";
    const http = requestEvent.requestContext?.http;
    const strippedHttpPath =
      http?.path && http.path.startsWith(stagePrefix) ? http.path.slice(stagePrefix.length) || "/" : http?.path;

    requestEvent = {
      ...requestEvent,
      rawPath: strippedPath,
      requestContext: {
        ...requestEvent.requestContext,
        http: http
          ? {
              ...http,
              path: strippedHttpPath ?? http.path,
            }
          : undefined,
      },
    };
  }

  return baseHandler(requestEvent, context);
};
