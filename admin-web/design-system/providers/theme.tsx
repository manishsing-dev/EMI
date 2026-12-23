import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type ThemeMode = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";
export type DensityMode = "compact" | "comfortable" | "spacious";

const THEME_KEY = "theme";
const DENSITY_KEY = "emiguard-density";

function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return "light";
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function readStoredThemeMode(): ThemeMode {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    if (raw === "dark" || raw === "true") return "dark";
    if (raw === "light" || raw === "false") return "light";
    return "system";
  } catch {
    return "system";
  }
}

export function readStoredDensity(): DensityMode {
  try {
    const raw = localStorage.getItem(DENSITY_KEY);
    if (raw === "compact" || raw === "comfortable" || raw === "spacious") return raw;
  } catch {
    // ignore storage errors
  }
  return "compact";
}

export function resolveTheme(mode: ThemeMode): ResolvedTheme {
  return mode === "system" ? getSystemTheme() : mode;
}

export function applyDocumentTheme(resolved: ResolvedTheme, mode: ThemeMode): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.setAttribute("data-theme", resolved);
  root.setAttribute("data-theme-mode", mode);
  root.style.colorScheme = resolved;
}

export function applyDocumentDensity(density: DensityMode): void {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-density", density);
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

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = (e: MediaQueryListEvent) => setSystemTheme(e.matches ? "dark" : "light");
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, []);

  const resolvedTheme: ResolvedTheme = themeMode === "system" ? systemTheme : themeMode;

  useEffect(() => {
    applyDocumentTheme(resolvedTheme, themeMode);
    try {
      if (themeMode === "system") localStorage.setItem(THEME_KEY, "system");
      else localStorage.setItem(THEME_KEY, themeMode);
    } catch {
      // ignore storage errors
    }
  }, [resolvedTheme, themeMode]);

  useEffect(() => {
    applyDocumentDensity(density);
    try {
      localStorage.setItem(DENSITY_KEY, density);
    } catch {
      // ignore storage errors
    }
  }, [density]);

  const value = useMemo<DesignSystemContextValue>(
    () => ({
      themeMode,
      resolvedTheme,
      isDark: resolvedTheme === "dark",
      setThemeMode: setThemeModeState,
      toggleTheme: () => setThemeModeState(resolvedTheme === "dark" ? "light" : "dark"),
      density,
      setDensity: setDensityState,
    }),
    [themeMode, resolvedTheme, density],
  );

  return (
    <DesignSystemContext.Provider value={value}>{children}</DesignSystemContext.Provider>
  );
}

export function useDesignSystem(): DesignSystemContextValue {
  const ctx = useContext(DesignSystemContext);
  if (!ctx) {
    return {
      themeMode: "system",
      resolvedTheme: getSystemTheme(),
      isDark: getSystemTheme() === "dark",
      setThemeMode: () => {},
      toggleTheme: () => {},
      density: "compact",
      setDensity: () => {},
    };
  }
  return ctx;
}
