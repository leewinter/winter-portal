import { createSubjects } from "@aryalabs/openauth";
import { object, string } from "valibot";

export const subjects = createSubjects({
  portalUser: object({
    userId: string(),
    email: string(),
  }),
});

export type PortalUser = typeof subjects.portalUser;
