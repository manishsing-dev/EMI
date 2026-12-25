import { Files, LayoutDashboard, Settings, Shield, Users } from "lucide-react";
import { isPlatformAdminRouteHash } from "./constants";

type MobileBottomNavProps = {
  page: number;
  onSelectPage: (idx: number) => void;
};

const NAV_ITEMS = [
  { idx: 0, label: "Home", Icon: LayoutDashboard },
  { idx: 1, label: "Device Users", Icon: Users },
  { idx: 3, label: "Sales", Icon: Files },
  { idx: 8, label: "Devices", Icon: Shield },
  { idx: 7, label: "Settings", Icon: Settings },
] as const;

export function MobileBottomNav({ page, onSelectPage }: MobileBottomNavProps) {
  return (
    <nav className="mobile-bottom-nav" aria-label="Quick navigation">
      {NAV_ITEMS.map(({ idx, label, Icon }) => (
        <button
          key={idx}
          type="button"
          aria-current={page === idx ? "page" : undefined}
          className={page === idx ? "mobile-nav-item is-active" : "mobile-nav-item"}
          onClick={() => {
            if (isPlatformAdminRouteHash(window.location.hash)) {
              window.history.replaceState(
                null,
                "",
                window.location.pathname + window.location.search,
              );
            }
            onSelectPage(idx);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        >
          <Icon size={18} aria-hidden="true" />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}
