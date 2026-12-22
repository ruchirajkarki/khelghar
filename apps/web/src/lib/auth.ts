import "server-only";
import { createAuth } from "@khelghar/platform/auth";

/** The site's accounts. Shared set-up: packages/platform/src/auth.ts. */
export const auth = createAuth();
