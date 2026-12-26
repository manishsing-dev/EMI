import { useState } from "react";
import { SlidersHorizontal, Bell, ChevronDown, HelpCircle, MapPin, Menu, Palette, Search, X } from "lucide-react";
import { useDesignSystem, type ThemeMode } from "../design-system";

interface AppHeaderProps {
  compact: boolean;
  onToggleCompact: () => void;
  onOpenMobileMenu: () => void;
  mobileMenuOpen: boolean;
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
  mobileMenuOpen,
  search,
  onSearchChange,
  branch,
  branches,
  onBranchChange,
  onHelpClick,
  hasAlerts,
  onOpenAlerts,
}: AppHeaderProps) {
  const [toolsOpen, setToolsOpen] = useState(false);
  const { themeMode, setThemeMode } = useDesignSystem();
  return (
    <header data-tools={toolsOpen} data-filtered={Boolean(branch)}>
      <button
        className="nav-collapse"
        aria-expanded={!compact}
        aria-label={compact ? "Expand navigation" : "Collapse navigation"}
        title={compact ? "Expand navigation" : "Collapse navigation"}
        onClick={onToggleCompact}
      >
        <Menu />
      </button>
      <button className="mobile" aria-label="Navigation" aria-expanded={mobileMenuOpen} aria-controls="workspace-sidebar" onClick={onOpenMobileMenu}>
        <Menu />
      </button>
      <div className="search" data-tour="global-search">
        <Search aria-hidden="true" />
        <input
          aria-label="Search records"
          placeholder="Search records…"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
        />
        {search && (
          <button type="button" aria-label="Clear search" onClick={() => onSearchChange("")}>
            <X aria-hidden="true" />
          </button>
        )}
      </div>
      <button
        type="button"
        className="header-tools"
        aria-label={branch ? `Workspace options, branch ${branch}` : "Workspace options"}
        aria-expanded={toolsOpen}
        onClick={() => setToolsOpen(!toolsOpen)}
      >
        <SlidersHorizontal aria-hidden="true" />
      </button>
      <label className="branch" data-tour="branch-filter">
        <MapPin aria-hidden="true" />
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
        <ChevronDown aria-hidden="true" />
      </label>
      <button
        type="button"
        className="lc-help-btn header-help-btn"
        aria-label="Help and product tour"
        title="Show me how"
        onClick={onHelpClick}
      >
        <HelpCircle aria-hidden="true" />
        <span>Help</span>
      </button>
      <label className="branch header-theme-select" aria-label="Appearance theme" title="Theme">
        <Palette aria-hidden="true" />
        <select
          value={themeMode}
          aria-label="Theme"
          onChange={(e) => setThemeMode(e.target.value as ThemeMode)}
        >
          <option value="light">Light</option>
          <option value="dark">Dark</option>
          <option value="ocean">Ocean</option>
          <option value="editorial">Editorial</option>
          <option value="system">System</option>
        </select>
        <ChevronDown aria-hidden="true" />
      </label>
      <button type="button" className="bell" aria-label="Collection alerts" onClick={onOpenAlerts}>
        <Bell aria-hidden="true" />
        {hasAlerts && <i />}
      </button>
    </header>
  );
}
