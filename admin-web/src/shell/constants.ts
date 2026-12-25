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
  "Device Users",
  "Inventory",
  "Sales",
  "Payments",
  "Disputes",
  "Reports",
  "Settings",
  "All Devices",
  "Guarantors",
  "Compatibility",
  "Learning Center",
  "Cash management",
  "Push diagnostics",
  "Payments & UPI",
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

export const SUPER_ADMIN_HASH = "#/super-admin";
export const PLATFORM_ADMIN_HASH = "#/platform-admin";
export const isPlatformAdminRouteHash = (hash: string) => {
  const normalized = (hash || "").trim().toLowerCase().split("?")[0].replace(/\/+$/, "");
  return normalized === SUPER_ADMIN_HASH || normalized === PLATFORM_ADMIN_HASH;
};
export type DashboardSection = "overview" | "staff" | "emis" | "devices" | "insights";

export const mask = (s: string) => "•••• " + s.slice(-4);
export const formatDisplayName = (raw: string): string => {
  const trimmed = raw.trim();
  if (!trimmed) return "Workspace user";
  const local = trimmed.includes("@") ? trimmed.split("@")[0] : trimmed;
  const cleaned = local.replace(/[._-]+/g, " ").trim();
  if (!cleaned) return trimmed;
  return cleaned
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
};

export const initials = (s: string) => {
  const source = formatDisplayName(s);
  return source
    .split(/\s+/)
    .map((x) => x[0] ?? "")
    .join("")
    .toUpperCase()
    .slice(0, 2);
};
