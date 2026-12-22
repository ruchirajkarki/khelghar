import { describe, expect, it } from "vitest";
import { can, canActOn, isStaff, roleOf } from "./permissions";

describe("roles", () => {
  it("treats anything unknown as a player", () => {
    expect(roleOf(null)).toBe("user");
    expect(roleOf("superuser")).toBe("user");
    expect(roleOf("admin,user")).toBe("admin");
    expect(isStaff(undefined)).toBe(false);
    expect(isStaff("moderator")).toBe(true);
  });

  it("lets moderators moderate but not manage", () => {
    expect(can("moderator", { user: ["ban"] })).toBe(true);
    expect(can("moderator", { report: ["resolve"] })).toBe(true);
    expect(can("moderator", { room: ["close"] })).toBe(true);
    expect(can("moderator", { game: ["block"] })).toBe(true);
    expect(can("moderator", { game: ["manage"] })).toBe(false);
    expect(can("moderator", { group: ["manage"] })).toBe(false);
    expect(can("moderator", { user: ["set-role"] })).toBe(false);
  });

  it("gives players nothing", () => {
    expect(can("user", { user: ["list"] })).toBe(false);
    expect(can("user", { stats: ["view"] })).toBe(false);
    expect(can(null, { report: ["list"] })).toBe(false);
  });
});

describe("canActOn", () => {
  const admin = { id: "a", role: "admin" as const };
  const mod = { id: "m", role: "moderator" as const };

  it("never lets anyone act on themselves", () => {
    expect(canActOn(admin, { id: "a", role: "admin" })).toBe(false);
    expect(canActOn(mod, { id: "m", role: "moderator" })).toBe(false);
  });

  it("lets only admins act on staff", () => {
    expect(canActOn(admin, { id: "m", role: "moderator" })).toBe(true);
    expect(canActOn(mod, { id: "a", role: "admin" })).toBe(false);
    expect(canActOn(mod, { id: "x", role: "moderator" })).toBe(false);
  });

  it("lets staff, and nobody else, act on players", () => {
    expect(canActOn(mod, { id: "p", role: "user" })).toBe(true);
    expect(canActOn(mod, { id: "p", role: null })).toBe(true);
    expect(canActOn({ id: "p", role: "user" }, { id: "q", role: "user" })).toBe(false);
  });
});
