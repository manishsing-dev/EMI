import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type ThemeMode = "light" | "dark" | "ocean" | "editorial" | "system";
export type ResolvedTheme = "light" | "dark" | "ocean" | "editorial";
export type DensityMode = "compact" | "comfortable" | "spacious";

const THEME_KEY = "theme";
const DENSITY_KEY = "emiguard-density";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return "light";
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function parseThemeMode(raw: string | null): ThemeMode {
  if (raw === "dark" || raw === "true") return "dark";
  if (raw === "ocean") return "ocean";
  if (raw === "editorial") return "editorial";
  if (raw === "system") return "system";
  return "light";
}

function parseDensityMode(raw: string | null): DensityMode {
  if (raw === "compact" || raw === "comfortable" || raw === "spacious") {
    return raw;
  }
  return "compact";
}

export function readStoredThemeMode(): ThemeMode {
  try {
    return parseThemeMode(localStorage.getItem(THEME_KEY));
  } catch {
    return "system";
  }
}

export function readStoredDensity(): DensityMode {
  try {
    return parseDensityMode(localStorage.getItem(DENSITY_KEY));
  } catch {
    return "compact";
  }
}

export function resolveTheme(mode: ThemeMode): ResolvedTheme {
  return mode === "system" ? getSystemTheme() : mode;
}

function syncMetaThemeColor(root: HTMLElement): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) return;
  const computed = getComputedStyle(root).getPropertyValue("--color-bg-primary").trim();
  if (computed) {
    meta.setAttribute("content", computed);
  }
}

export function applyDocumentTheme(resolved: ResolvedTheme, mode: ThemeMode): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.setAttribute("data-theme", resolved);
  root.setAttribute("data-theme-mode", mode);
  root.classList.toggle("dark", resolved === "dark");
  root.style.colorScheme = resolved === "dark" ? "dark" : "light";
  syncMetaThemeColor(root);
}

export function applyDocumentDensity(density: DensityMode): void {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-density", density);
}

/**
 * Call once in main.tsx before createRoot().render() to prevent any
 * light/dark flash or density shift on initial page load.
 */
export function initDocumentDesignSystem(): {
  themeMode: ThemeMode;
  resolvedTheme: ResolvedTheme;
  density: DensityMode;
} {
  const themeMode = readStoredThemeMode();
  const resolvedTheme = resolveTheme(themeMode);
  const density = readStoredDensity();
  applyDocumentTheme(resolvedTheme, themeMode);
  applyDocumentDensity(density);
  return { themeMode, resolvedTheme, density };
}

type DesignSystemContextValue = {
  themeMode: ThemeMode;
  resolvedTheme: ResolvedTheme;
  isDark: boolean;
  setThemeMode: (mode: ThemeMode) => void;
  toggleTheme: () => void;
  density: DensityMode;
  setDensity: (density: DensityMode) => void;
};

const DesignSystemContext = createContext<DesignSystemContextValue | null>(null);

export function DesignSystemProvider({
  children,
  defaultThemeMode,
  defaultDensity,
}: {
  children: ReactNode;
  defaultThemeMode?: ThemeMode;
  defaultDensity?: DensityMode;
}) {
  const [themeMode, setThemeModeState] = useState<ThemeMode>(
    () => defaultThemeMode ?? readStoredThemeMode(),
  );
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(getSystemTheme);
  const [density, setDensityState] = useState<DensityMode>(
    () => defaultDensity ?? readStoredDensity(),
  );

  // Follow OS theme changes (with fallback for older Android WebViews)
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = (e: MediaQueryListEvent) =>
      setSystemTheme(e.matches ? "dark" : "light");

    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", listener);
      return () => mq.removeEventListener("change", listener);
    }
    mq.addListener(listener);
    return () => mq.removeListener(listener);
  }, []);

  // Sync theme and density across open browser tabs
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_KEY) {
        setThemeModeState(parseThemeMode(e.newValue));
      } else if (e.key === DENSITY_KEY) {
        setDensityState(parseDensityMode(e.newValue));
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const resolvedTheme: ResolvedTheme =
    themeMode === "system" ? systemTheme : themeMode;

  useIsomorphicLayoutEffect(() => {
    applyDocumentTheme(resolvedTheme, themeMode);
    try {
      localStorage.setItem(THEME_KEY, themeMode);
    } catch {
      // ignore storage errors
    }
  }, [resolvedTheme, themeMode]);

  useIsomorphicLayoutEffect(() => {
    applyDocumentDensity(density);
    try {
      localStorage.setItem(DENSITY_KEY, density);
    } catch {
      // ignore storage errors
    }
  }, [density]);

  const setThemeMode = useCallback((mode: ThemeMode) => {
    setThemeModeState(mode);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeModeState((prev) => (resolveTheme(prev) === "dark" ? "light" : "dark"));
  }, []);

  const setDensity = useCallback((next: DensityMode) => {
    setDensityState(next);
  }, []);

  const value = useMemo<DesignSystemContextValue>(
    () => ({
      themeMode,
      resolvedTheme,
      isDark: resolvedTheme === "dark",
      setThemeMode,
      toggleTheme,
      density,
      setDensity,
    }),
    [themeMode, resolvedTheme, setThemeMode, toggleTheme, density, setDensity],
  );

  return (
    <DesignSystemContext.Provider value={value}>
      {children}
    </DesignSystemContext.Provider>
  );
}

const NOOP = () => { };

export function useDesignSystem(): DesignSystemContextValue {
  const ctx = useContext(DesignSystemContext);
  if (!ctx) {
    const resolved = getSystemTheme();
    return {
      themeMode: "system",
      resolvedTheme: resolved,
      isDark: resolved === "dark",
      setThemeMode: NOOP,
      toggleTheme: NOOP,
      density: "compact",
      setDensity: NOOP,
    };
  }
  return ctx;
}