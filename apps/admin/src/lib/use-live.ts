"use client";
import { useQuery } from "@tanstack/react-query";
import type { Live } from "./live";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new ApiError(res.status, `The server answered ${res.status}`);
  return res.json() as Promise<T>;
}

const EVERY_MS = 5_000;

/**
 * Live rooms, open reports and game access, re-read every few seconds while the
 * tab is visible. The desk layout fills in the first copy, so data is always there.
 */
export function useLive(): { live: Live; stale: boolean } {
  const { data, isError } = useQuery({
    queryKey: ["live"],
    queryFn: ({ signal }) => getJson<Live>("/api/live", signal),
    refetchInterval: EVERY_MS,
  });
  if (!data) throw new Error("useLive() needs the desk layout's first copy");
  return { live: data, stale: isError };
}
