"use client";
import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import type { Live } from "@/lib/live";
import { ApiError } from "@/lib/use-live";

/** Signed out or no longer staff: reload, and the server sends them to the right page. */
const onError = (e: Error) => {
  if (e instanceof ApiError && (e.status === 401 || e.status === 403)) window.location.reload();
};

export function LiveProvider({ live, children }: { live: Live; children: ReactNode }) {
  const [client] = useState(() => {
    const c = new QueryClient({
      queryCache: new QueryCache({ onError }),
      defaultOptions: {
        queries: {
          staleTime: 4_000,
          retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2,
        },
      },
    });
    c.setQueryData(["live"], live);
    return c;
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
