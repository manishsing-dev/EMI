import { useRef, type KeyboardEventHandler, type ReactNode } from "react";
import { cn } from "../utilities/format";

export interface AppShellProps {
  dark: boolean;
  compact: boolean;
  menuOpen: boolean;
  sidebar: ReactNode;
  header: ReactNode;
  navigation: ReactNode;
  overlays?: ReactNode;
  pageKey: string | number;
  pageClassName?: string;
  onKeyDown?: KeyboardEventHandler<HTMLDivElement>;
  children: ReactNode;
}

export function AppShell({
  dark,
  compact,
  menuOpen,
  sidebar,
  header,
  navigation,
  overlays,
  pageKey,
  pageClassName,
  onKeyDown,
  children,
}: AppShellProps) {
  const pageRef = useRef<HTMLElement>(null);
  return (
    <div className={cn("app", "workspace-shell", dark && "dark")} data-compact={compact} onKeyDown={onKeyDown}>
      <a className="workspace-skip" href="#workspace-content" inert={menuOpen} onClick={(event) => {
        event.preventDefault();
        pageRef.current?.focus();
      }}>Skip to content</a>
      {sidebar}
      <main inert={menuOpen}>
        {header}
        <article ref={pageRef} id="workspace-content" tabIndex={-1} data-page={pageKey} className={pageClassName}>
          {children}
        </article>
      </main>
      <div className="workspace-mobile-navigation" inert={menuOpen}>{navigation}</div>
      {overlays}
    </div>
  );
}
