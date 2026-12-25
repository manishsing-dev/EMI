import { Bell, ChevronDown, HelpCircle, MapPin, Menu, Moon, Search, Sun, X } from "lucide-react";

interface AppHeaderProps {
  compact: boolean;
  onToggleCompact: () => void;
  onOpenMobileMenu: () => void;
  search: string;
  onSearchChange: (value: string) => void;
  branch: string;
  branches: string[];
  onBranchChange: (branch: string) => void;
  page: number;
  onHelpClick: () => void;
  dark: boolean;
  toggleTheme: () => void;
  hasAlerts: boolean;
  onOpenAlerts: () => void;
}

export function AppHeader({
  compact,
  onToggleCompact,
  onOpenMobileMenu,
  search,
  onSearchChange,
  branch,
  branches,
  onBranchChange,
  dark,
  toggleTheme,
  onHelpClick,
  hasAlerts,
  onOpenAlerts,
}: AppHeaderProps) {
  return (
    <header>
      <button
        className="nav-collapse"
        aria-expanded={!compact}
        aria-label={compact ? "Expand navigation" : "Collapse navigation"}
        title={compact ? "Expand navigation" : "Collapse navigation"}
        onClick={onToggleCompact}
      >
        <Menu />
      </button>
      <button className="mobile" aria-label="Navigation" onClick={onOpenMobileMenu}>
        <Menu />
      </button>
      <div className="search" data-tour="global-search">
        <Search />
        <input
          aria-label="Search records"
          placeholder={
            window.innerWidth < 760
              ? "Search…"
              : "Search customers, devices, agreements..."
          }
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
        />
        {search && (
          <button aria-label="Clear search" onClick={() => onSearchChange("")}>
            <X />
          </button>
        )}
      </div>
      <label className="branch" data-tour="branch-filter">
        <MapPin />
        <select
          value={branch}
          aria-label="Branch"
          onChange={(e) => onBranchChange(e.target.value)}
        >
          <option value="">All branches</option>
          {branches.map((b) => (
            <option key={b}>{b}</option>
          ))}
        </select>
        <ChevronDown />
      </label>
      <button
        className="lc-help-btn"
        aria-label="Help and product tour"
        title="Show me how"
        onClick={onHelpClick}
      >
        <HelpCircle />
        <span>Help</span>
      </button>
      <button
        type="button"
        className="lc-help-btn"
        aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
        title={dark ? "Light theme" : "Dark theme"}
        onClick={toggleTheme}
      >
        {dark ? <Sun /> : <Moon />}
      </button>
      <button className="bell" aria-label="Collection alerts" onClick={onOpenAlerts}>
        <Bell />
        {hasAlerts && <i />}
      </button>
    </header>
  );
}
