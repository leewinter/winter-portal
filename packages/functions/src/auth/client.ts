import { createClient } from "@aryalabs/openauth/client";
import { subjects } from "./subjects";
import type { HttpEvent } from "../types/aws";

const client = createClient({
  clientID: "winter-portal-api",
  issuer: process.env.AUTH_URL ?? "",
});

export type Verified = Awaited<ReturnType<typeof client.verify>>;

export async function requireUser(event: Pick<HttpEvent, "headers">): Promise<Verified> {
  const header = event.headers?.authorization ?? event.headers?.Authorization;
  if (!header) {
    throw new Error("Missing Authorization header");
  }
  const token = header.replace(/^[Bb]earer\s+/u, "");
  const verified = await client.verify(subjects, token);
  if ("err" in verified) {
    throw verified.err;
  }
  if (!verified.subject) {
    throw new Error("Verified subject missing");
  }
  return verified;
}
