import type { DensityMode, ThemeMode } from "../../../design-system";
import type { Workspace } from "../../../shared/types/model";

type GeneralSettingsPanelProps = {
  workspace: Workspace;
  role: string;
  hasSignOut: boolean;
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  density: DensityMode;
  setDensity: (density: DensityMode) => void;
  dark: boolean;
  toggleTheme: () => void;
};

export function GeneralSettingsPanel({
  workspace,
  role,
  hasSignOut,
  themeMode,
  setThemeMode,
  density,
  setDensity,
  dark,
  toggleTheme,
}: GeneralSettingsPanelProps) {
  return (
    <section className="panel u-stack-md">
      <div className="settings-general-head">
        <h2>{workspace.name}</h2>
        <p className="settings-general-meta">
          {workspace.user} · {role}
        </p>
        {hasSignOut ? (
          <p className="settings-general-status">Connected to Supabase staging.</p>
        ) : (
          <p className="settings-general-status">
            Local simulation only. Use fictional information. Records stay
            in this browser.
          </p>
        )}
      </div>
      {workspace.changeShop && (
        <button className="outline" onClick={workspace.changeShop}>
          Switch shop
        </button>
      )}
      <div className="settings-grid">
        <label>
          Appearance theme
          <select
            aria-label="Appearance theme"
            value={themeMode}
            onChange={(e) => setThemeMode(e.target.value as ThemeMode)}
          >
            <option value="system">System default</option>
            <option value="light">Light theme</option>
            <option value="dark">Dark theme</option>
          </select>
        </label>
        <label>
          Display density
          <select
            aria-label="Display density"
            value={density}
            onChange={(e) => setDensity(e.target.value as DensityMode)}
          >
            <option value="compact">Compact (default)</option>
            <option value="comfortable">Comfortable</option>
            <option value="spacious">Spacious</option>
          </select>
        </label>
      </div>
      <label className="check">
        <input type="checkbox" checked={dark} onChange={toggleTheme} />
        Dark theme
      </label>
    </section>
  );
}
