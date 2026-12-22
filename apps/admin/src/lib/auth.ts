import "server-only";
import { createAuth } from "@khelghar/platform/auth";

/** Staff accounts only: no sign-up, and players are refused at sign-in. */
export const auth = createAuth({ staffOnly: true });
