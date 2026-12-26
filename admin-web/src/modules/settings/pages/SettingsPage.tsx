import { useEffect, useState } from "react";
import {
  Building2,
  Database,
  Headphones,
  Palette,
  Plug,
  RotateCcw,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { DensityMode, ThemeMode } from "../../../design-system";
import { writeInventoryIntegrationSetting } from "../../../shared/lib/sale-utils";
import type { Row, Workspace } from "../../../shared/types/model";
import { BranchAdmin } from "../../branches/pages/branches";
import { CorporateWorkspaceSection } from "../../corporate/components/CorporateWorkspaceSection";
import { DataManagement } from "../../data/pages/data-management";
import { soleOwner, TestDevice } from "../../devices/pages/test-device";
import { Staff } from "../../staff/pages/staff";
import { GeneralSettingsPanel } from "../components/GeneralSettingsPanel";
import { ComplianceSettings } from "./compliance-settings";
import { Integrations } from "./integrations";

type SettingsTab = "general" | "staff" | "branches" | "test-device" | "integrations" | "data";
type CorpTab = "branding" | "setup" | "team" | "reports" | "support";
type SideMenuKey =
  | "company"
  | "branding"
  | "team"
  | "integrations"
  | "data"
  | "test-device"
  | "compliance"
  | "support";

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
  onOpenAgreement,
  onReload,
  onGoInventory,
}: SettingsPageProps) {
  const [canReuseTestDevice, setCanReuseTestDevice] = useState(false);

  const testDeviceEligible = Boolean(
    owner &&
      workspace.role === "owner" &&
      workspace.staff &&
      workspace.sales?.voidWrongSale &&
      workspace.deviceFinancing,
  );

  useEffect(() => {
    let active = true;
    if (!testDeviceEligible || !workspace.staff) {
      setCanReuseTestDevice(false);
      return;
    }
    workspace.staff
      .list()
      .then((people) => {
        if (active) setCanReuseTestDevice(soleOwner(people, workspace.user));
      })
      .catch(() => {
        if (active) setCanReuseTestDevice(false);
      });
    return () => {
      active = false;
    };
  }, [testDeviceEligible, workspace.staff, workspace.user, staffRevision]);

  const [sideKey, setSideKey] = useState<SideMenuKey>(() => {
    if (settingsTab === "integrations") return "integrations";
    if (settingsTab === "data") return "data";
    if (settingsTab === "test-device") return "test-device";
    if (settingsTab === "staff" || settingsTab === "branches") return "team";
    return "company";
  });
  const [teamSub, setTeamSub] = useState<"staff" | "branches" | "org">(() => {
    if (settingsTab === "branches") return "branches";
    if (settingsTab === "staff") return "staff";
    return workspace.staff ? "staff" : workspace.branchAdmin ? "branches" : "org";
  });

  const menuItems: Array<{ key: SideMenuKey; label: string; icon: typeof Building2; show: boolean }> = [
    { key: "company", label: "Company", icon: Building2, show: true },
    { key: "branding", label: "Branding", icon: Palette, show: owner },
    {
      key: "team",
      label: "Team",
      icon: Users,
      show: Boolean(workspace.staff || workspace.branchAdmin || owner),
    },
    { key: "integrations", label: "Integrations", icon: Plug, show: Boolean(workspace.integrations) },
    { key: "data", label: "Data management", icon: Database, show: owner },
    { key: "test-device", label: "Reuse test device", icon: RotateCcw, show: canReuseTestDevice },
    { key: "compliance", label: "Compliance", icon: ShieldCheck, show: owner },
    { key: "support", label: "Support", icon: Headphones, show: owner },
  ];

  const visibleMenu = menuItems.filter((item) => item.show);
  const activeKey: SideMenuKey = visibleMenu.some((item) => item.key === sideKey)
    ? sideKey
    : "company";

  function selectMenu(next: SideMenuKey) {
    setSideKey(next);
    if (next === "integrations") {
      setSettingsTab("integrations");
    } else if (next === "data") {
      setSettingsTab("data");
    } else if (next === "test-device") {
      setSettingsTab("test-device");
    } else if (next === "team") {
      if (teamSub === "branches" && workspace.branchAdmin) setSettingsTab("branches");
      else if (workspace.staff) setSettingsTab("staff");
      else {
        setSettingsTab("general");
        setCorpTab("team");
      }
    } else {
      setSettingsTab("general");
      if (next === "branding") setCorpTab("branding");
      if (next === "company") setCorpTab("setup");
      if (next === "compliance") setCorpTab("reports");
      if (next === "support") setCorpTab("support");
    }
  }

  return (
    <div className="settings-shell">
      <nav className="settings-side-nav" aria-label="Settings menu">
        {visibleMenu.map((item) => {
          const Icon = item.icon;
          const isActive = activeKey === item.key;
          return (
            <button
              key={item.key}
              type="button"
              className={isActive ? "is-active" : undefined}
              aria-current={isActive ? "page" : undefined}
              onClick={() => selectMenu(item.key)}
            >
              <Icon size={16} aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="settings-content">
        {activeKey === "company" && (
          <>
            <GeneralSettingsPanel
              workspace={workspace}
              role={role}
              hasSignOut={hasSignOut}
              themeMode={themeMode}
              setThemeMode={setThemeMode}
              density={density}
              setDensity={setDensity}
            />
            {owner && (
              <CorporateWorkspaceSection
                company={workspace.shop}
                owner={owner}
                corpTab={corpTab}
                setCorpTab={setCorpTab}
                singleSection="setup"
              />
            )}
          </>
        )}

        {activeKey === "branding" && owner && (
          <CorporateWorkspaceSection
            company={workspace.shop}
            owner={owner}
            corpTab={corpTab}
            setCorpTab={setCorpTab}
            singleSection="branding"
          />
        )}

        {activeKey === "team" && (
          <>
            <div className="settings-subnav" role="tablist" aria-label="Team settings">
              {workspace.staff && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={teamSub === "staff"}
                  className={teamSub === "staff" ? "is-active" : undefined}
                  onClick={() => {
                    setTeamSub("staff");
                    setSettingsTab("staff");
                  }}
                >
                  Staff
                </button>
              )}
              {workspace.branchAdmin && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={teamSub === "branches"}
                  className={teamSub === "branches" ? "is-active" : undefined}
                  onClick={() => {
                    setTeamSub("branches");
                    setSettingsTab("branches");
                  }}
                >
                  Branches
                </button>
              )}
              {owner && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={teamSub === "org"}
                  className={teamSub === "org" ? "is-active" : undefined}
                  onClick={() => {
                    setTeamSub("org");
                    setCorpTab("team");
                  }}
                >
                  Team &amp; Org
                </button>
              )}
            </div>
            {teamSub === "staff" && workspace.staff && (
              <Staff
                key={shop + "-" + branch}
                revision={staffRevision}
                workspace={workspace}
              />
            )}
            {teamSub === "branches" && workspace.branchAdmin && (
              <BranchAdmin api={workspace.branchAdmin} branches={branches} revision={staffRevision} />
            )}
            {teamSub === "org" && owner && (
              <CorporateWorkspaceSection
                company={workspace.shop}
                owner={owner}
                corpTab={corpTab}
                setCorpTab={setCorpTab}
                singleSection="team"
              />
            )}
          </>
        )}

        {activeKey === "integrations" && workspace.integrations && (
          <Integrations key={shop} api={workspace.integrations} />
        )}

        {activeKey === "data" && owner && (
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

        {activeKey === "test-device" && canReuseTestDevice && (
          <TestDevice
            workspace={workspace}
            loans={list}
            reload={onReload}
            inventory={onGoInventory}
          />
        )}

        {activeKey === "compliance" && owner && (
          <>
            <ComplianceSettings workspace={workspace} />
            <CorporateWorkspaceSection
              company={workspace.shop}
              owner={owner}
              corpTab={corpTab}
              setCorpTab={setCorpTab}
              singleSection="reports"
            />
          </>
        )}

        {activeKey === "support" && owner && (
          <CorporateWorkspaceSection
            company={workspace.shop}
            owner={owner}
            corpTab={corpTab}
            setCorpTab={setCorpTab}
            singleSection="support"
          />
        )}
      </div>
    </div>
  );
}
