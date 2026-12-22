import { createAuthClient } from "better-auth/react";

// Same origin as this app, so no baseURL is needed.
export const authClient = createAuthClient();
