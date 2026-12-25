import type { DensityMode, ThemeMode } from "../../../design-system";
import { writeInventoryIntegrationSetting } from "../../../shared/lib/sale-utils";
import type { Row, Workspace } from "../../../shared/types/model";
import { BranchAdmin } from "../../branches/pages/branches";
import { CorporateWorkspaceSection } from "../../corporate/components/CorporateWorkspaceSection";
import { DataManagement } from "../../data/pages/data-management";
import { Staff } from "../../staff/pages/staff";
import { GeneralSettingsPanel } from "../components/GeneralSettingsPanel";
import { ComplianceSettings } from "./compliance-settings";
import { Integrations } from "./integrations";

type SettingsTab = "general" | "staff" | "branches" | "integrations" | "data";
type CorpTab = "branding" | "setup" | "team" | "reports" | "support";

interface SettingsPageProps {
  workspace: Workspace;
  shop: string;
  branch: string;
  branches: string[];
  owner: boolean;
  role: string;
  hasSignOut: boolean;
  staffRevision: number;
  settingsTab: SettingsTab;
  setSettingsTab: (tab: SettingsTab) => void;
  corpTab: CorpTab;
  setCorpTab: (tab: CorpTab) => void;
  list: Row[];
  customers: Row[];
  devices: Row[];
  loans: Row[];
  inventoryIntegrationEnabled: boolean;
  setInventoryIntegrationEnabled: (enabled: boolean) => void;
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  density: DensityMode;
  setDensity: (density: DensityMode) => void;
  dark: boolean;
  toggleTheme: () => void;
  onOpenAgreement: (loan: Row) => void;
  onReload: () => Promise<void>;
  onGoInventory: () => void;
}

export function SettingsPage({
  workspace,
  shop,
  branch,
  branches,
  owner,
  role,
  hasSignOut,
  staffRevision,
  settingsTab,
  setSettingsTab,
  corpTab,
  setCorpTab,
  list,
  customers,
  devices,
  loans,
  inventoryIntegrationEnabled,
  setInventoryIntegrationEnabled,
  themeMode,
  setThemeMode,
  density,
  setDensity,
  dark,
  toggleTheme,
  onOpenAgreement,
  onReload,
  onGoInventory,
}: SettingsPageProps) {
  return (
    <>
      {(workspace.staff || workspace.branchAdmin || workspace.integrations) && (
        <div
          className="ds-tabs ds-tabs-segmented sale-view-tabs settings-tabs"
          role="tablist"
          aria-label="Settings sections"
        >
          <button
            type="button"
            role="tab"
            aria-selected={settingsTab === "general"}
            className={settingsTab === "general" ? "ds-tab is-active" : "ds-tab"}
            onClick={() => setSettingsTab("general")}
          >
            Shop &amp; Theme
          </button>
          {workspace.staff && (
            <button
              type="button"
              role="tab"
              aria-selected={settingsTab === "staff"}
              className={settingsTab === "staff" ? "ds-tab is-active" : "ds-tab"}
              onClick={() => setSettingsTab("staff")}
            >
              Staff
            </button>
          )}
          {workspace.branchAdmin && (
            <button
              type="button"
              role="tab"
              aria-selected={settingsTab === "branches"}
              className={settingsTab === "branches" ? "ds-tab is-active" : "ds-tab"}
              onClick={() => setSettingsTab("branches")}
            >
              Branches
            </button>
          )}
          {workspace.integrations && (
            <button
              type="button"
              role="tab"
              aria-selected={settingsTab === "integrations"}
              className={settingsTab === "integrations" ? "ds-tab is-active" : "ds-tab"}
              onClick={() => setSettingsTab("integrations")}
            >
              Integrations
            </button>
          )}
          {owner && (
            <button
              type="button"
              role="tab"
              aria-selected={settingsTab === "data"}
              className={settingsTab === "data" ? "ds-tab is-active" : "ds-tab"}
              onClick={() => setSettingsTab("data")}
            >
              Data management
            </button>
          )}
        </div>
      )}
      {settingsTab === "data" && owner && (
        <DataManagement
          workspace={workspace}
          customers={customers}
          devices={devices}
          loans={loans}
          inventoryIntegrationEnabled={inventoryIntegrationEnabled}
          onToggleInventoryIntegration={async (enabled) => {
            if (workspace.dataManagement) {
              const saved = await workspace.dataManagement.setInventoryIntegration(enabled);
              writeInventoryIntegrationSetting(saved);
              setInventoryIntegrationEnabled(saved);
              await onReload();
            } else {
              writeInventoryIntegrationSetting(enabled);
              setInventoryIntegrationEnabled(enabled);
            }
          }}
          onOpenAgreement={onOpenAgreement}
          onReload={onReload}
        />
      )}
      {settingsTab === "integrations" && workspace.integrations && (
        <Integrations key={shop} api={workspace.integrations} />
      )}
      {settingsTab === "branches" && workspace.branchAdmin && (
        <BranchAdmin api={workspace.branchAdmin} branches={branches} revision={staffRevision} />
      )}
      {settingsTab === "staff" && workspace.staff && (
        <Staff
          key={shop + "-" + branch}
          revision={staffRevision}
          workspace={workspace}
          loans={list}
          reload={onReload}
          inventory={onGoInventory}
        />
      )}
      {settingsTab === "general" && <ComplianceSettings workspace={workspace} />}
      {settingsTab === "general" && (
        <GeneralSettingsPanel
          workspace={workspace}
          role={role}
          hasSignOut={hasSignOut}
          themeMode={themeMode}
          setThemeMode={setThemeMode}
          density={density}
          setDensity={setDensity}
          dark={dark}
          toggleTheme={toggleTheme}
        />
      )}
      {owner && (
        <CorporateWorkspaceSection
          company={workspace.shop}
          owner={owner}
          corpTab={corpTab}
          setCorpTab={setCorpTab}
        />
      )}
    </>
  );
}
