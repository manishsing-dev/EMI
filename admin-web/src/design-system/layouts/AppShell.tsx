import type { ReactNode } from "react";
import { cn } from "../utilities/format";

export interface AppShellProps {
  dark: boolean;
  compact: boolean;
  menuOpen: boolean;
  onCloseMenu: () => void;
  sidebar: ReactNode;
  header: ReactNode;
  pageKey: string | number;
  children: ReactNode;
  className?: string;
}

export function AppShell({
  dark,
  compact,
  menuOpen,
  onCloseMenu,
  sidebar,
  header,
  pageKey,
  children,
  className,
}: AppShellProps) {
  return (
    <div
      className={cn("app", dark && "dark", className)}
      data-compact={compact}
      onKeyDown={(e) => {
        if (e.key === "Escape" && menuOpen) onCloseMenu();
      }}
    >
      {menuOpen && (
        <button
          type="button"
          className="shade"
          aria-label="Close navigation"
          onClick={onCloseMenu}
        />
      )}
      <aside className={menuOpen ? "visible" : ""}>{sidebar}</aside>
      <main>
        <header>{header}</header>
        <article data-page={pageKey}>{children}</article>
      </main>
    </div>
  );
}
