import { useState, type CSSProperties } from "react";
import {
  Bell,
  CheckCircle2,
  Clock3,
  HandCoins,
  IndianRupee,
  Moon,
  Plus,
  Sun,
  Monitor,
  TriangleAlert,
} from "lucide-react";
import {
  ActionMenu,
  AlertBanner,
  Badge,
  BottomSheet,
  Breadcrumb,
  Button,
  Card,
  Checkbox,
  ConfirmationDialog,
  CurrencyInput,
  DataGrid,
  DatePicker,
  Dialog,
  Drawer,
  EmptyState,
  ErrorState,
  Field,
  FilterBar,
  IconButton,
  Input,
  LoadingIndicator,
  MultiSelect,
  PageHeader,
  Radio,
  SearchInput,
  SectionHeader,
  Select,
  Skeleton,
  StatCard,
  StatusBadge,
  Switch,
  Tabs,
  Textarea,
  ToastRegion,
  Tooltip,
  formatCurrency,
  useDesignSystem,
  type DensityMode,
  type ThemeMode,
  type ToastItem,
} from "../../../design-system";

type SampleRow = {
  id: string;
  customer: string;
  device: string;
  amount: number;
  balance: number;
  due: string;
  status: string;
};

const SAMPLE_ROWS: SampleRow[] = [
  { id: "SG-1001", customer: "Aarav Patel", device: "Galaxy A55 5G", amount: 3499900, balance: 2100000, due: "2026-12-28", status: "Active" },
  { id: "SG-1002", customer: "Diya Sharma", device: "Redmi Note 14 Pro", amount: 2499900, balance: 840000, due: "2026-12-23", status: "Due today" },
  { id: "SG-1003", customer: "Kabir Mehta", device: "OnePlus Nord 4", amount: 2999900, balance: 1500000, due: "2026-12-10", status: "Overdue" },
  { id: "SG-1004", customer: "Meera Nair", device: "Vivo V40", amount: 3199900, balance: 0, due: "", status: "Completed" },
  { id: "SG-1005", customer: "Rohan Desai", device: "Pixel 8a", amount: 4299900, balance: 2800000, due: "2027-01-05", status: "Hold" },
];

const SEMANTIC_SWATCHES = [
  { name: "bg-primary", cssVar: "--color-bg-primary" },
  { name: "surface", cssVar: "--color-surface" },
  { name: "surface-hover", cssVar: "--color-surface-hover" },
  { name: "border-default", cssVar: "--color-border-default" },
  { name: "text-primary", cssVar: "--color-text-primary" },
  { name: "text-muted", cssVar: "--color-text-muted" },
  { name: "accent", cssVar: "--color-accent" },
  { name: "accent-soft", cssVar: "--color-accent-soft" },
  { name: "success-bg", cssVar: "--color-success-bg" },
  { name: "warning-bg", cssVar: "--color-warning-bg" },
  { name: "danger-bg", cssVar: "--color-danger-bg" },
  { name: "info-bg", cssVar: "--color-info-bg" },
];

const SPACE_STEPS = [
  { label: "--space-1", value: "4px" },
  { label: "--space-2", value: "8px" },
  { label: "--space-3", value: "12px" },
  { label: "--space-4", value: "16px" },
  { label: "--space-5", value: "20px" },
  { label: "--space-6", value: "24px" },
  { label: "--space-8", value: "32px" },
  { label: "--space-12", value: "48px" },
];

export default function DesignSystemPreview() {
  const { themeMode, setThemeMode, density, setDensity } = useDesignSystem();
  const [tab, setTab] = useState<"tokens" | "controls" | "data" | "overlays">("tokens");
  const [search, setSearch] = useState("");
  const [channels, setChannels] = useState<string[]>(["sms", "upi"]);
  const [notifyOn, setNotifyOn] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = (message: string, tone: ToastItem["tone"] = "success") => {
    setToasts((prev) => [...prev, { id: String(Date.now() + Math.random()), message, tone }]);
  };

  return (
    <div className="ds-preview-stack">
      <PageHeader
        breadcrumbs={
          <Breadcrumb
            items={[
              { label: "More tools" },
              { label: "Design system preview" },
            ]}
          />
        }
        title="EMIGuard Design System"
        meta={
          <span>
            Live visual reference using synthetic sample data only — zero production records.
          </span>
        }
        actions={
          <div className="ds-cluster">
            <div className="ds-tabs ds-tabs-segmented" role="group" aria-label="Theme mode">
              {([
                ["light", "Light", Sun],
                ["dark", "Dark", Moon],
                ["system", "System", Monitor],
              ] as Array<[ThemeMode, string, typeof Sun]>).map(([mode, label, Icon]) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={themeMode === mode}
                  className={themeMode === mode ? "ds-tab is-active" : "ds-tab"}
                  onClick={() => setThemeMode(mode)}
                >
                  <Icon size={14} aria-hidden="true" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
            <Select
              aria-label="Density mode"
              className="ds-select-sm"
              value={density}
              onChange={(e) => setDensity(e.target.value as DensityMode)}
              options={[
                { value: "compact", label: "Compact (default)" },
                { value: "comfortable", label: "Comfortable" },
                { value: "spacious", label: "Spacious" },
              ]}
            />
          </div>
        }
      />

      <Tabs
        label="Design system sections"
        variant="underline"
        active={tab}
        onChange={setTab}
        items={[
          { key: "tokens", label: "Tokens & Typography" },
          { key: "controls", label: "Buttons & Forms" },
          { key: "data", label: "Cards & DataGrid" },
          { key: "overlays", label: "Overlays & States" },
        ]}
      />

      {tab === "tokens" && (
        <div className="ds-preview-stack">
          <Card>
            <SectionHeader
              title="Semantic color tokens"
              description="Layer 2 purpose-based tokens automatically adapt between Light and Dark themes."
            />
            <div className="ds-swatch-grid u-mt-3">
              {SEMANTIC_SWATCHES.map((sw) => (
                <div key={sw.name} className="ds-swatch">
                  <div className="ds-swatch-chip" style={{ "--swatch-color": `var(${sw.cssVar})` } as CSSProperties} />
                  <div className="ds-swatch-meta">
                    <span className="ds-label">{sw.name}</span>
                    <code className="ds-caption ds-mono">{sw.cssVar}</code>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <div className="ds-preview-grid-2">
            <Card>
              <SectionHeader title="Typography scale" description="Inter Variable with tabular numerals." />
              <div className="u-stack-md u-mt-3">
                <div className="ds-page-title">Page Title (20–24px)</div>
                <div className="ds-section-title">Section Title (16px)</div>
                <div className="ds-card-title">Card Title (15px)</div>
                <div className="ds-body">Body text (14px) — Clear, balanced fintech readability.</div>
                <div className="ds-description">Description / secondary copy (13px)</div>
                <div className="ds-caption">Caption / table metadata (12px)</div>
                <div className="ds-amount-lg">₹1,24,850.00</div>
              </div>
            </Card>

            <Card>
              <SectionHeader title="Spacing scale (4px grid)" description="Consistent layout rhythm across every module." />
              <div className="u-stack-sm u-mt-3">
                {SPACE_STEPS.map((st) => (
                  <div key={st.label} className="ds-space-row">
                    <code className="ds-caption ds-mono">{st.label}</code>
                    <div className="ds-space-bar" style={{ width: st.value }} />
                    <span className="ds-caption ds-numeric">{st.value}</span>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}

      {tab === "controls" && (
        <div className="ds-preview-stack">
          <Card>
            <SectionHeader title="Buttons & variants" description="Consistent heights driven by the active density mode." />
            <div className="ds-cluster u-mt-3">
              <Button variant="primary" leftIcon={<Plus size={14} />}>Primary action</Button>
              <Button variant="brand">Brand action</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="outline">Outline</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="danger">Danger</Button>
              <Button variant="link">Link action</Button>
              <Button variant="primary" loading>Saving…</Button>
              <Button variant="outline" disabled>Disabled</Button>
              <Tooltip content="Collection alerts">
                <IconButton label="Alerts" variant="outline">
                  <Bell size={16} />
                </IconButton>
              </Tooltip>
            </div>
          </Card>

          <Card>
            <SectionHeader title="Form controls" description="Accessible labels, required indicators, descriptions, and validation states." />
            <div className="ds-preview-grid-2 u-mt-3">
              <Field label="Customer name" required description="Matches government ID.">
                <Input placeholder="e.g. Aarav Patel" />
              </Field>
              <Field label="Sale price" required error="Amount must be greater than ₹0.">
                <CurrencyInput defaultValue="34,999.00" invalid />
              </Field>
              <Field label="Installment start date">
                <DatePicker defaultValue="2026-12-23" />
              </Field>
              <Field label="Branch">
                <Select
                  options={[
                    { value: "main", label: "Main Branch" },
                    { value: "east", label: "East Plaza" },
                  ]}
                />
              </Field>
              <Field label="Global filter">
                <SearchInput label="Demo search" value={search} onChange={setSearch} placeholder="Search sample records…" />
              </Field>
              <Field label="Notes">
                <Textarea placeholder="Add inspection or handover notes…" />
              </Field>
            </div>
            <div className="u-stack-md u-mt-3">
              <MultiSelect
                label="Reminder channels"
                values={channels}
                onChange={setChannels}
                options={[
                  { value: "sms", label: "SMS" },
                  { value: "upi", label: "UPI QR" },
                  { value: "push", label: "App Push" },
                ]}
              />
              <div className="ds-cluster">
                <Checkbox label="Customer consent recorded" defaultChecked />
                <Radio name="demo-mode" label="Flat interest" defaultChecked />
                <Radio name="demo-mode" label="Reducing balance" />
              </div>
              <Switch
                label="Instant payment alerts"
                description="Notify staff when a new receipt is recorded."
                checked={notifyOn}
                onChange={setNotifyOn}
              />
            </div>
          </Card>

          <Card>
            <SectionHeader title="Status badges" description="Color paired with iconography so meaning never depends solely on color." />
            <div className="ds-cluster u-mt-3">
              <StatusBadge status="Active" />
              <StatusBadge status="Available" />
              <StatusBadge status="Completed" />
              <StatusBadge status="Due today" />
              <StatusBadge status="Overdue" />
              <StatusBadge status="Hold" />
              <Badge tone="neutral" dot>Archived</Badge>
            </div>
          </Card>
        </div>
      )}

      {tab === "data" && (
        <div className="ds-preview-stack">
          <div className="ds-preview-grid-4">
            <StatCard featured label="Collected this month" value={formatCurrency(12485000)} subtext="42 receipts" icon={<HandCoins size={16} />} tone="success" />
            <StatCard label="Due today" value={formatCurrency(1890000)} subtext="7 installments" icon={<Clock3 size={16} />} tone="warning" />
            <StatCard label="Overdue" value={formatCurrency(925000)} subtext="3 agreements" icon={<TriangleAlert size={16} />} tone="danger" />
            <StatCard label="Outstanding" value={formatCurrency(41200000)} subtext="18 active agreements" icon={<IndianRupee size={16} />} tone="info" />
          </div>

          <Card padding="none">
            <div className="pad">
              <SectionHeader title="Reusable DataGrid" description="Responsive priority columns, mobile card mode, sorting, filtering, resizing, selection, and safe CSV export." />
              <FilterBar className="u-mt-2">
                <Badge tone="info">Sample dataset (5 rows)</Badge>
              </FilterBar>
            </div>
            <DataGrid<SampleRow>
              name="Sample agreements"
              items={SAMPLE_ROWS}
              allowExport
              bulkActions={(items, clear) => (
                <Button size="sm" variant="outline" onClick={() => { pushToast(`Export preview for ${items.length} selected rows`, "info"); clear(); }}>
                  Action ({items.length})
                </Button>
              )}
              columns={[
                { label: "Agreement", value: (r) => r.id, pinned: true, priority: 1 },
                { label: "Customer", value: (r) => r.customer, priority: 1 },
                { label: "Device", value: (r) => r.device, priority: 2 },
                { label: "Sale amount", value: (r) => r.amount, render: (r) => formatCurrency(r.amount), numeric: true, priority: 3 },
                { label: "Outstanding", value: (r) => r.balance, render: (r) => formatCurrency(r.balance), numeric: true, priority: 1 },
                { label: "Status", value: (r) => r.status, render: (r) => <StatusBadge status={r.status} />, priority: 1 },
                {
                  label: "Actions",
                  action: true,
                  value: () => "",
                  render: (r) => (
                    <ActionMenu
                      items={[
                        { label: `Inspect ${r.id}`, onSelect: () => pushToast(`Opened ${r.id}`, "info") },
                        { label: "Record sample event", onSelect: () => pushToast("Sample event logged", "success") },
                      ]}
                    />
                  ),
                },
              ]}
            />
          </Card>
        </div>
      )}

      {tab === "overlays" && (
        <div className="ds-preview-stack">
          <Card>
            <SectionHeader title="Overlays & notifications" description="Dialogs, confirmation dialogs, side drawers, bottom sheets, and toasts." />
            <div className="ds-cluster u-mt-3">
              <Button variant="primary" onClick={() => setDialogOpen(true)}>Open Dialog</Button>
              <Button variant="danger" onClick={() => setConfirmOpen(true)}>Confirmation Dialog</Button>
              <Button variant="outline" onClick={() => setDrawerOpen(true)}>Open Drawer</Button>
              <Button variant="outline" onClick={() => setSheetOpen(true)}>Open Bottom Sheet</Button>
              <Button variant="brand" leftIcon={<CheckCircle2 size={14} />} onClick={() => pushToast("Sample notification saved cleanly.", "success")}>Trigger Toast</Button>
            </div>
          </Card>

          <div className="ds-preview-grid-2">
            <Card>
              <SectionHeader title="Alerts" />
              <div className="u-stack-sm u-mt-3">
                <AlertBanner tone="info" title="Informational">System theme follows OS preference unless overridden.</AlertBanner>
                <AlertBanner tone="success" title="Success">Design tokens compiled without hardcoded colors.</AlertBanner>
                <AlertBanner tone="warning" title="Attention">Manual confirmation required for sensitive actions.</AlertBanner>
                <AlertBanner tone="danger" title="Error">Connection interrupted — retry before resubmitting.</AlertBanner>
              </div>
            </Card>

            <Card>
              <SectionHeader title="Loading & states" />
              <div className="u-stack-md u-mt-3">
                <LoadingIndicator label="Syncing sample ledger…" />
                <div className="u-stack-sm">
                  <Skeleton width="60%" height={18} />
                  <Skeleton width="100%" height={14} />
                  <Skeleton width="85%" height={14} />
                </div>
              </div>
            </Card>
          </div>

          <div className="ds-preview-grid-2">
            <Card><EmptyState title="No pending disputes" description="All reviewed agreements are currently clear." /></Card>
            <Card><ErrorState description="Unable to refresh records in this preview." onRetry={() => pushToast("Retry triggered", "info")} /></Card>
          </div>
        </div>
      )}

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="Sample Dialog"
        subtitle="Token-backed modal with backdrop blur and Escape dismissal."
        footer={
          <>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Close</Button>
            <Button variant="primary" onClick={() => { setDialogOpen(false); pushToast("Confirmed dialog action"); }}>Save</Button>
          </>
        }
      >
        <p className="ds-body">Dialogs reuse consistent headers, sticky action footers, and accessible focus rings.</p>
      </Dialog>

      <ConfirmationDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => { setConfirmOpen(false); pushToast("Destructive preview confirmed", "warning"); }}
        title="Confirm sample action?"
        description="Sensitive actions always require explicit user confirmation before proceeding."
        confirmLabel="Confirm"
        danger
      />

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Contextual Drawer"
        subtitle="Secondary workflows slide in without leaving the page."
      >
        <p className="ds-body">Use drawers for contextual filters, quick edits, and secondary inspection panels.</p>
      </Drawer>

      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Mobile Filter Sheet"
      >
        <p className="ds-body">On mobile viewports, advanced filters and quick actions present inside an ergonomic bottom sheet.</p>
        <Button variant="primary" fullWidth onClick={() => setSheetOpen(false)}>Apply filters</Button>
      </BottomSheet>

      <ToastRegion toasts={toasts} onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />
    </div>
  );
}
