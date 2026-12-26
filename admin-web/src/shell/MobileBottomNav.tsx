import { Wallet, Files, LayoutDashboard, Settings, Shield, Smartphone, Users } from "lucide-react";
import { isPlatformAdminRouteHash } from "./constants";

type MobileBottomNavProps = {
  page: number;
  clerk: boolean;
  inventoryEnabled: boolean;
  onSelectPage: (idx: number) => void;
};

const NAV_ITEMS = [
  { idx: 0, label: "Home", Icon: LayoutDashboard },
  { idx: 1, label: "Users", accessibleLabel: "Device Users", Icon: Users },
  { idx: 3, label: "Sales", Icon: Files },
  { idx: 8, label: "Devices", Icon: Shield },
  { idx: 4, label: "Payments", Icon: Wallet },
] as const;

const CLERK_ITEMS = [
  { idx: 2, label: "Inventory", Icon: Smartphone },
  { idx: 7, label: "Settings", Icon: Settings },
] as const;

export function MobileBottomNav({ page, clerk, inventoryEnabled, onSelectPage }: MobileBottomNavProps) {
  const items = clerk ? CLERK_ITEMS.filter((item) => item.idx !== 2 || inventoryEnabled) : NAV_ITEMS;
  return (
    <nav className="mobile-bottom-nav" aria-label="Quick navigation">
      {items.map((item) => (
        <button
          key={item.idx}
          type="button"
          aria-current={page === item.idx ? "page" : undefined}
          aria-label={"accessibleLabel" in item ? item.accessibleLabel : undefined}
          className={page === item.idx ? "mobile-nav-item is-active" : "mobile-nav-item"}
          onClick={() => {
            if (isPlatformAdminRouteHash(window.location.hash)) {
              window.history.replaceState(
                null,
                "",
                window.location.pathname + window.location.search,
              );
            }
            onSelectPage(item.idx);
          }}
        >
          <item.Icon size={20} aria-hidden="true" />
          <span>{item.label}</span>
        </button>
      ))}
    </nav>
  );
}
