import { Field, Select, type DensityMode, type ThemeMode } from "../../../design-system";
import type { Workspace } from "../../../shared/types/model";

type GeneralSettingsPanelProps = {
  workspace: Workspace;
  role: string;
  hasSignOut: boolean;
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  density: DensityMode;
  setDensity: (density: DensityMode) => void;
};

export function GeneralSettingsPanel({
  workspace,
  role,
  hasSignOut,
  themeMode,
  setThemeMode,
  density,
  setDensity,
}: GeneralSettingsPanelProps) {
  return (
    <section className="panel u-stack-md">
      <div className="settings-general-head">
        <h2>{workspace.name}</h2>
        <p className="settings-general-meta">
          {workspace.user} · {role}
        </p>
        {hasSignOut ? (
          <p className="settings-general-status">Connected workspace</p>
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
      <h3>Display preferences</h3>
      <div className="settings-grid">
        <Field label="Appearance theme" htmlFor="settings-appearance">
          <Select
            id="settings-appearance"
            value={themeMode}
            onChange={(e) => setThemeMode(e.target.value as ThemeMode)}
          >
            <option value="light">Light</option>
            <option value="dark">Dark</option>
            <option value="ocean">Ocean</option>
            <option value="editorial">Editorial</option>
            <option value="system">System default</option>
          </Select>
        </Field>
        <Field label="Display density" htmlFor="settings-density">
          <Select
            id="settings-density"
            value={density}
            onChange={(e) => setDensity(e.target.value as DensityMode)}
          >
            <option value="compact">Compact (default)</option>
            <option value="comfortable">Comfortable</option>
            <option value="spacious">Spacious</option>
          </Select>
        </Field>
      </div>
    </section>
  );
}
