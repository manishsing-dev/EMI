import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEventHandler,
  type MouseEvent,
  type ReactNode,
} from "react";
import { cn } from "../utilities/format";
import { DensityMode, useDesignSystem } from "../providers/theme";

export interface AppShellProps {
  dark: boolean;
  compact: boolean;
  density?: DensityMode;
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
  density,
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
  const [contentScrolled, setContentScrolled] = useState(false);
  useEffect(() => {
    pageRef.current?.scrollTo({ top: 0 });
    setContentScrolled(false);
  }, [pageKey]);
  const { resolvedTheme } = useDesignSystem();

  // Lock background scroll while the mobile navigation drawer is open
  useEffect(() => {
    if (!menuOpen || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [menuOpen]);

  const handleSkipToContent = useCallback((event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    pageRef.current?.focus();
  }, []);

  return (
    <div
      className={cn("app", "workspace-shell", resolvedTheme === "dark" && "dark")}
      data-theme={resolvedTheme}
      data-compact={compact}
      data-density={density}
      data-menu-open={menuOpen ? "true" : "false"}
      onKeyDown={onKeyDown}
    >
      <a
        className="workspace-skip"
        href="#workspace-content"
        inert={menuOpen}
        onClick={handleSkipToContent}
      >
        Skip to content
      </a>

      {sidebar}

      <main className="workspace-main" inert={menuOpen}>
        {header}
        <article
          ref={pageRef}
          id="workspace-content"
          aria-labelledby="workspace-title"
          tabIndex={-1}
          data-page={pageKey}
          data-content-scrolled={contentScrolled}
          onScroll={(event) => setContentScrolled(event.currentTarget.scrollTop > 0)}
          className={cn("workspace-page", pageClassName)}
        >
          {children}
        </article>
      </main>

      <div className="workspace-mobile-navigation" inert={menuOpen}>
        {navigation}
      </div>

      {overlays}
    </div>
  );
}