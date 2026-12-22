import {
  FlagIcon,
  Gamepad2Icon,
  HistoryIcon,
  LayoutDashboardIcon,
  RadioIcon,
  UsersIcon,
  UsersRoundIcon,
} from "lucide-react";

export const NAV = [
  { href: "/", label: "Control room", icon: LayoutDashboardIcon },
  { href: "/reports", label: "Reports", icon: FlagIcon },
  { href: "/rooms", label: "Live rooms", icon: RadioIcon },
  { href: "/players", label: "Players", icon: UsersIcon },
  { href: "/games", label: "Games", icon: Gamepad2Icon },
  { href: "/groups", label: "Groups", icon: UsersRoundIcon },
  { href: "/activity", label: "Staff activity", icon: HistoryIcon },
] as const;
