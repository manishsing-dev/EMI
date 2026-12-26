import { useEffect, useRef, useState } from "react";
import { SlidersHorizontal, Bell, HelpCircle, MapPin, Menu, Palette, Search, X } from "lucide-react";
import { Select, ThemeSelect } from "../design-system";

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
  onHelpClick: () => void;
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
  // Matches the existing design-system mobile navigation breakpoint (1000px).
  const [mobile, setMobile] = useState(() => window.matchMedia("(max-width: 1000px)").matches);
  const toolsRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 1000px)");
    const update = () => {
      setMobile(query.matches);
      if (!query.matches) setToolsOpen(false);
    };
    query.addEventListener("change", update);
    update();
    return () => query.removeEventListener("change", update);
  }, []);
  const [scrolled, setScrolled] = useState(() => window.scrollY > 0);
  useEffect(() => {
    const onScroll = () => {
      const content = document.getElementById("workspace-content");
      setScrolled(window.scrollY > 0 || Boolean(content && content.scrollTop > 0));
    };
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll, true);
  }, []);

  return (
    <header
      className="workspace-toolbar"
      data-scrolled={scrolled}
      data-tools={toolsOpen}
      data-filtered={Boolean(branch)}
      onKeyDown={(event) => {
        if (!mobile || !toolsOpen || event.key !== "Escape" || event.defaultPrevented) return;
        // Native and customizable selects own their Escape key, including when their picker
        // closes before the event reaches this disclosure. Keep the select focused.
        if (event.target instanceof Element && event.target.closest("select")) return;
        if (document.activeElement instanceof HTMLSelectElement) return;
        event.stopPropagation();
        setToolsOpen(false);
        toolsRef.current?.focus();
      }}
    >
      <button
        type="button"
        className={mobile ? "mobile workspace-nav-toggle" : "nav-collapse workspace-nav-toggle"}
        aria-expanded={mobile ? mobileMenuOpen : !compact}
        aria-controls={mobile ? "workspace-sidebar" : undefined}
        aria-label={mobile ? "Navigation" : compact ? "Expand navigation" : "Collapse navigation"}
        title={mobile ? "Open navigation" : compact ? "Expand navigation" : "Collapse navigation"}
        onClick={mobile ? onOpenMobileMenu : onToggleCompact}
      >
        <Menu aria-hidden="true" />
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
        ref={toolsRef}
        aria-controls="workspace-toolbar-context"
        aria-label={branch ? `Workspace options, branch ${branch}` : "Workspace options"}
        aria-expanded={toolsOpen}
        onClick={() => setToolsOpen((open) => !open)}
      >
        <SlidersHorizontal aria-hidden="true" />
      </button>
      <div className="workspace-toolbar-context" id="workspace-toolbar-context">
      <label className="toolbar-select header-branch-select" data-tour="branch-filter">
        <MapPin aria-hidden="true" />
        <Select
          value={branch}
          aria-label="Branch"
          onChange={(e) => onBranchChange(e.target.value)}
        >
          <option value="">All branches</option>
          {branches.map((b) => (
            <option key={b}>{b}</option>
          ))}
        </Select>
      </label>
      <button
        type="button"
        className="header-help-btn"
        aria-label="Help and product tour"
        title="Show me how"
        onClick={onHelpClick}
      >
        <HelpCircle aria-hidden="true" />
        <span>Help</span>
      </button>
      <label className="toolbar-select header-theme-select" title="Appearance">
        <Palette aria-hidden="true" />
        <ThemeSelect aria-label="Theme" />
      </label>
      </div>
      <button type="button" className="bell" aria-label="Collection alerts" onClick={onOpenAlerts}>
        <Bell aria-hidden="true" />
        {hasAlerts && <i />}
      </button>
    </header>
  );
}
