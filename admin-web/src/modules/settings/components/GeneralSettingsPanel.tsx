import { ArrowLeftRight, Building2, Monitor, ShieldCheck } from "lucide-react";
import { Field, Select, ThemeSelect, type DensityMode } from "../../../design-system";
import type { Workspace } from "../../../shared/types/model";

type GeneralSettingsPanelProps = {
  workspace: Workspace;
  role: string;
  hasSignOut: boolean;
  density: DensityMode;
  setDensity: (density: DensityMode) => void;
};

export function GeneralSettingsPanel({
  workspace,
  role,
  hasSignOut,
  density,
  setDensity,
}: GeneralSettingsPanelProps) {
  return (
    <>
      <section className="panel settings-account" aria-labelledby="settings-account-name">
        <div className="settings-account-summary">
          <span className="settings-account-avatar" aria-hidden="true">
            <Building2 size={22} />
          </span>
          <div className="settings-general-head">
            <h2 id="settings-account-name">{workspace.name}</h2>
            <p className="settings-general-meta">{workspace.user} · {role}</p>
          </div>
        </div>
        <div className="settings-account-footer">
          <p className="settings-general-status" data-connected={hasSignOut}>
            <ShieldCheck size={16} aria-hidden="true" />
            {hasSignOut
              ? "Connected workspace"
              : "Local simulation only. Use fictional information. Records stay in this browser."}
          </p>
          {workspace.changeShop && (
            <button className="outline" onClick={workspace.changeShop}>
              <ArrowLeftRight size={16} aria-hidden="true" /> Switch shop
            </button>
          )}
        </div>
      </section>

      <section className="panel settings-card settings-display" aria-labelledby="settings-display-title">
        <div className="settings-card-head">
          <span className="settings-icon" aria-hidden="true"><Monitor size={19} /></span>
          <div>
            <h2 id="settings-display-title">Display preferences</h2>
            <p>Personalize the look and spacing of your workspace.</p>
          </div>
        </div>
        <div className="settings-grid">
          <Field label="Appearance theme" htmlFor="settings-appearance">
            <ThemeSelect id="settings-appearance" systemLabel="System default" />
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
    </>
  );
}
