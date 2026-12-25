import {
  LayoutDashboard,
  Users,
  Smartphone,
  Files,
  Wallet,
  MessagesSquare,
  ChartNoAxesCombined,
  Settings,
  Shield,
  UserCheck,
  BookOpen,
  Bell,
  HandCoins,
  Palette,
  ShieldCheck,
} from "lucide-react";

export const pages = [
  "Dashboard",
  "Workers",
  "Inventory",
  "Allocating Assets",
  "Collections",
  "Disputes",
  "Reports",
  "Settings",
  "Device Controls",
  "Guarantors",
  "Compatibility",
  "Learning Center",
  "Cash management",
  "Push diagnostics",
  "Payments",
  "Returns & refunds",
  "Design system",
  "Platform Super Admin",
];

export const icons = [
  LayoutDashboard,
  Users,
  Smartphone,
  Files,
  Wallet,
  MessagesSquare,
  ChartNoAxesCombined,
  Settings,
  Shield,
  UserCheck,
  Smartphone,
  BookOpen,
  Wallet,
  Bell,
  HandCoins,
  Files,
  Palette,
  ShieldCheck,
];

export const PLATFORM_ADMIN_HASH = "#/platform-admin";
export type DashboardSection = "overview" | "staff" | "emis" | "devices" | "insights";

export const mask = (s: string) => "•••• " + s.slice(-4);
export const initials = (s: string) =>
  s
    .split(" ")
    .map((x) => x[0])
    .join("")
    .slice(0, 2);
