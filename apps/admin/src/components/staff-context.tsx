"use client";
import { can as canRole, type Permission, type Role } from "@khelghar/platform/permissions";
import { createContext, type ReactNode, useContext, useMemo } from "react";

interface Desk {
  staff: { id: string; name: string; role: Role };
  /** The players' site, for "Open the game". */
  siteUrl: string;
  /** Whether to show a button. The server action checks again. */
  can: (p: Permission) => boolean;
}
const Context = createContext<Desk | null>(null);

export function DeskProvider({
  staff,
  siteUrl,
  children,
}: Omit<Desk, "can"> & { children: ReactNode }) {
  const value = useMemo(
    () => ({ staff, siteUrl, can: (p: Permission) => canRole(staff.role, p) }),
    [staff, siteUrl],
  );
  return <Context value={value}>{children}</Context>;
}

export function useDesk() {
  const v = useContext(Context);
  if (!v) throw new Error("useDesk() outside the desk layout");
  return v;
}
