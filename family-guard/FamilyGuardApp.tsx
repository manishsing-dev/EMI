import { useEffect, useState } from "react";
import {
  Activity,
  ExternalLink,
  Home,
  MapPin,
  Moon,
  Plus,
  Settings,
  Shield,
  SlidersHorizontal,
  Sun,
} from "lucide-react";
import type {
  AgeGroup,
  DeviceCommand,
  DevicePolicy,
  FamilyDevice,
  FamilyGuardStore,
  FamilyInvitation,
  MainSection,
  PersonalizationSettings,
  ReleaseRecord,
  SafeZone,
  ScheduleProfile,
  TimeRequest,
} from "./types";
import {
  createInitialStore,
  loadStore,
  prioritizeCommandQueue,
  saveStore,
} from "./state";
import { HomeView } from "./components/HomeView";
import { LocationView } from "./components/LocationView";
import { ControlsView } from "./components/ControlsView";
import { ActivityView } from "./components/ActivityView";
import { SettingsView } from "./components/SettingsView";
import { DeviceDetailDrawer } from "./components/DeviceDetailDrawer";
import { EnrollmentWizard } from "./components/EnrollmentWizard";
import { ReleaseWizard } from "./components/ReleaseWizard";
import { LiveAuthBanner, LiveAuthGate } from "./components/LiveAuthBanner";
import {
  createEmptyStore,
  fetchFamilySnapshot,
  fetchMyFamilies,
  getCurrentUser,
  getFamilyGuardSupabase,
  isSupabaseConfigured,
  rpcAddSafeZone,
  rpcAddSchedule,
  rpcAddWebRule,
  rpcArchiveMember,
  rpcCreateFamily,
  rpcIssueCommand,
  rpcIssueInvitation,
  rpcRecordManualLocation,
  rpcResolveSos,
  rpcResolveTimeRequest,
  rpcSetMemberLocationSharing,
  rpcToggleSchedule,
  rpcToggleWebRule,
  rpcTriggerSos,
  rpcUnlinkDevice,
  rpcUpdatePolicy,
  rpcUpdateRetention,
  rpcUpdateSafeZone,
  sha256Hex,
  subscribeFamilyRealtime,
} from "./supabase";
import "./family-guard.css";

const SECTION_LABELS: Record<MainSection, string> = {
  home: "Home",
  location: "Family location",
  controls: "Device controls",
  activity: "Activity",
  settings: "Settings",
};

export function FamilyGuardApp() {
  const initialMode: "live" | "demo" = isSupabaseConfigured() ? "live" : "demo";
  const [dataMode, setDataMode] = useState<"live" | "demo">(initialMode);
  const [store, setStore] = useState<FamilyGuardStore>(() =>
    initialMode === "live" ? createEmptyStore(loadStore().personalization) : loadStore(),
  );
  const [section, setSection] = useState<MainSection>("home");
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [showInvite, setShowInvite] = useState(false);
  const [releaseTarget, setReleaseTarget] = useState<FamilyDevice | null>(null);
  const [switching, setSwitching] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [liveUserEmail, setLiveUserEmail] = useState<string | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);

  async function runLive(action: () => Promise<unknown>, successMsg?: string) {
    const client = getFamilyGuardSupabase();
    if (!client) {
      setLiveError("Supabase is not configured. Switch to demo mode to preview sample records.");
      notify("Live backend unavailable");
      return;
    }
    setLiveError(null);
    try {
      await action();
      await syncFromSupabase();
      if (successMsg) notify(successMsg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Live Supabase request failed.";
      setLiveError(msg);
      notify(msg);
    }
  }

  async function syncFromSupabase() {
    const client = getFamilyGuardSupabase();
    if (!client) return;
    setLiveError(null);
    try {
      const user = await getCurrentUser(client);
      if (!user) {
        setLiveUserEmail(null);
        setStore((prev) => createEmptyStore(prev.personalization));
        return;
      }
      setLiveUserEmail(user.email ?? user.id);
      const families = await fetchMyFamilies(client);
      if (!families.length) {
        setStore((prev) => createEmptyStore(prev.personalization));
        return;
      }
      const activeId = families.some((f) => f.id === store.activeFamilyId)
        ? store.activeFamilyId
        : families[0].id;
      const snap = await fetchFamilySnapshot(client, activeId, store.personalization);
      setStore((prev) => ({
        ...prev,
        families,
        ...snap,
      }));
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : "Unable to load live family data.");
    }
  }

  useEffect(() => {
    if (dataMode !== "live") return;
    void syncFromSupabase();
    const client = getFamilyGuardSupabase();
    if (!client || !store.activeFamilyId) return;
    return subscribeFamilyRealtime(client, store.activeFamilyId, () => {
      void syncFromSupabase();
    });
  }, [dataMode, store.activeFamilyId]);

  useEffect(() => {
    if (dataMode === "demo") {
      saveStore(store);
    }
  }, [store, dataMode]);

  // Apply theme & accessibility preferences cleanly on documentElement
  useEffect(() => {
    const pref = store.personalization.theme;
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    const apply = () => {
      const resolved = pref === "dark" ? "dark" : pref === "light" ? "light" : mq?.matches ? "dark" : "light";
      document.documentElement.setAttribute("data-theme", resolved);
      document.documentElement.style.colorScheme = resolved;
      document.documentElement.classList.toggle("dark", resolved === "dark");
      try {
        localStorage.setItem("fg-theme", pref);
      } catch {
        // ignore
      }
    };
    apply();
    mq?.addEventListener("change", apply);
    return () => mq?.removeEventListener("change", apply);
  }, [store.personalization.theme]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(id);
  }, [toast]);

  const activeFamily = store.families.find((f) => f.id === store.activeFamilyId) ?? store.families[0];
  const primaryGuardian = store.members.find(
    (m) => m.familyId === store.activeFamilyId && m.role === "primary_guardian",
  );
  const unreadCount = store.notifications.filter(
    (n) => n.familyId === store.activeFamilyId && !n.read,
  ).length;
  const selectedDevice = selectedDeviceId
    ? store.devices.find((d) => d.id === selectedDeviceId) ?? null
    : null;

  function notify(msg: string) {
    setToast(msg);
  }

  function addAudit(eventType: string, summary: string, actorName?: string) {
    const now = new Date().toISOString();
    return {
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      familyId: store.activeFamilyId,
      actorName: actorName ?? primaryGuardian?.displayName ?? "Guardian",
      actorRole: "primary_guardian" as const,
      eventType,
      summary,
      timestamp: now,
    };
  }

  function handleResolveTimeRequest(req: TimeRequest, status: "approved" | "denied") {
    if (dataMode === "live") {
      const client = getFamilyGuardSupabase();
      if (!client) return;
      void runLive(
        () => rpcResolveTimeRequest(client, store.activeFamilyId, req.id, status),
        status === "approved" ? `Approved +${req.requestedMinutes} min on ${req.appLabel}` : "Request declined",
      );
      return;
    }
    const now = new Date().toISOString();
    setStore((prev) => {
      const nextPolicies = { ...prev.policies };
      if (status === "approved" && nextPolicies[req.deviceId]) {
        nextPolicies[req.deviceId] = {
          ...nextPolicies[req.deviceId],
          dailyLimitMinutes: Math.min(720, nextPolicies[req.deviceId].dailyLimitMinutes + req.requestedMinutes),
          revision: nextPolicies[req.deviceId].revision + 1,
          syncState: "pending",
        };
      }
      return {
        ...prev,
        policies: nextPolicies,
        timeRequests: prev.timeRequests.map((r) =>
          r.id === req.id ? { ...r, status, resolvedAt: now } : r,
        ),
        notifications: [
          {
            id: `n-${Date.now()}`,
            familyId: prev.activeFamilyId,
            category: "requests",
            title: `${status === "approved" ? "Approved" : "Declined"} +${req.requestedMinutes}m for ${req.appLabel}`,
            body: status === "approved" ? "Queued updated daily limit to device." : "Request closed by guardian.",
            severity: "info",
            timestamp: now,
            read: false,
            dedupeKey: `res-${req.id}`,
          },
          ...prev.notifications,
        ],
        auditLogs: [
          addAudit(
            status === "approved" ? "request.approved" : "request.denied",
            `${status === "approved" ? "Approved" : "Declined"} +${req.requestedMinutes} min on ${req.appLabel}`,
          ),
          ...prev.auditLogs,
        ],
      };
    });
    notify(status === "approved" ? `Approved +${req.requestedMinutes} min on ${req.appLabel}` : "Request declined");
  }

  function handleToggleMemberLocation(memberId: string, enabled: boolean) {
    const target = store.members.find((m) => m.id === memberId);
    if (!target) return;
    if (dataMode === "live") {
      const client = getFamilyGuardSupabase();
      if (!client) return;
      void runLive(
        () => rpcSetMemberLocationSharing(client, store.activeFamilyId, memberId, enabled),
        `${target.displayName}: location sharing ${enabled ? "enabled" : "paused"}`,
      );
      return;
    }
    setStore((prev) => ({
      ...prev,
      members: prev.members.map((m) =>
        m.id === memberId
          ? {
              ...m,
              locationSharingEnabled: enabled,
              locationConsentLabel: enabled
                ? m.role === "child"
                  ? "Disclosed · Active"
                  : "Voluntary · On"
                : m.role === "child"
                  ? "Paused by guardian"
                  : "Paused by member",
              locationRevokedAt: enabled ? null : new Date().toISOString(),
            }
          : m,
      ),
      auditLogs: [
        addAudit(
          enabled ? "location.enabled" : "location.paused",
          `${enabled ? "Enabled" : "Paused"} location sharing for ${target.displayName}`,
        ),
        ...prev.auditLogs,
      ],
    }));
    notify(`${target.displayName}: location sharing ${enabled ? "enabled" : "paused"}`);
  }

  function handleToggleSafeZone(
    zoneId: string,
    field: "enabled" | "notifyArrival" | "notifyDeparture",
    value: boolean,
  ) {
    if (dataMode === "live") {
      const client = getFamilyGuardSupabase();
      if (!client) return;
      void runLive(() => rpcUpdateSafeZone(client, store.activeFamilyId, zoneId, field, value));
      return;
    }
    setStore((prev) => ({
      ...prev,
      safeZones: prev.safeZones.map((z) => (z.id === zoneId ? { ...z, [field]: value } : z)),
    }));
  }

  function handleAddSafeZone(zone: Omit<SafeZone, "id" | "familyId">) {
    if (dataMode === "live") {
      const client = getFamilyGuardSupabase();
      if (!client) return;
      void runLive(() => rpcAddSafeZone(client, store.activeFamilyId, zone), `Added safe zone "${zone.name}"`);
      return;
    }
    setStore((prev) => ({
      ...prev,
      safeZones: [
        ...prev.safeZones,
        { ...zone, id: `sz-${Date.now()}`, familyId: prev.activeFamilyId },
      ],
      auditLogs: [addAudit("safe_zone.created", `Added safe zone "${zone.name}"`), ...prev.auditLogs],
    }));
    notify(`Added safe zone "${zone.name}"`);
  }

  function handleTriggerSos(memberId: string, note: string) {
    if (dataMode === "live") {
      const client = getFamilyGuardSupabase();
      if (!client) return;
      void runLive(() => rpcTriggerSos(client, store.activeFamilyId, memberId, note), "Emergency SOS alert triggered");
      return;
    }
    const member = store.members.find((m) => m.id === memberId);
    const loc = store.locations.find((l) => l.memberId === memberId);
    const now = new Date().toISOString();
    setStore((prev) => ({
      ...prev,
      sosEvents: [
        {
          id: `sos-${Date.now()}`,
          familyId: prev.activeFamilyId,
          memberId,
          status: "active",
          note,
          placeLabel: loc?.placeLabel ?? "Location sharing unavailable",
          triggeredAt: now,
        },
        ...prev.sosEvents,
      ],
      notifications: [
        {
          id: `n-sos-${Date.now()}`,
          familyId: prev.activeFamilyId,
          category: "sos",
          title: `Emergency SOS · ${member?.displayName ?? "Family member"}`,
          body: `${loc?.placeLabel ?? "No live location"} — ${note}`,
          severity: "critical",
          timestamp: now,
          read: false,
          dedupeKey: `sos-${Date.now()}`,
        },
        ...prev.notifications,
      ],
      auditLogs: [addAudit("sos.triggered", `Emergency SOS triggered for ${member?.displayName ?? "member"}`), ...prev.auditLogs],
    }));
    notify("Emergency SOS alert triggered");
  }

  function handleResolveSos(sosId: string) {
    if (dataMode === "live") {
      const client = getFamilyGuardSupabase();
      if (!client) return;
      void runLive(() => rpcResolveSos(client, store.activeFamilyId, sosId), "SOS alert marked resolved");
      return;
    }
    const now = new Date().toISOString();
    setStore((prev) => ({
      ...prev,
      sosEvents: prev.sosEvents.map((s) =>
        s.id === sosId ? { ...s, status: "resolved", resolvedAt: now } : s,
      ),
      auditLogs: [addAudit("sos.resolved", "Resolved Emergency SOS alert"), ...prev.auditLogs],
    }));
    notify("SOS alert marked resolved");
  }

  function handleUpdateRetention(days: number) {
    if (dataMode === "live") {
      const client = getFamilyGuardSupabase();
      if (!client) return;
      void runLive(
        () => rpcUpdateRetention(client, store.activeFamilyId, days),
        `Location history retention set to ${days} days`,
      );
      return;
    }
    setStore((prev) => ({
      ...prev,
      families: prev.families.map((f) =>
        f.id === prev.activeFamilyId ? { ...f, locationRetentionDays: days } : f,
      ),
    }));
    notify(`Location history retention set to ${days} days`);
  }

  function handleUpdatePolicy(deviceId: string, patch: Partial<DevicePolicy>) {
    const dev = store.devices.find((d) => d.id === deviceId);
    const owner = dev ? store.members.find((m) => m.id === dev.memberId) : undefined;
    if (!owner || owner.role !== "child") {
      notify("Parental controls cannot be applied to adult accounts");
      return;
    }
    const current = store.policies[deviceId];
    if (!current) return;
    if (dataMode === "live") {
      const client = getFamilyGuardSupabase();
      if (!client) return;
      const merged: DevicePolicy = { ...current, ...patch };
      void runLive(async () => {
        await rpcUpdatePolicy(client, store.activeFamilyId, deviceId, merged);
        await rpcIssueCommand(client, store.activeFamilyId, deviceId, "sync_policy", `Sync policy update`);
      }, "Policy update queued (awaiting device confirmation)");
      return;
    }
    const now = new Date().toISOString();
    setStore((prev) => {
      const cur = prev.policies[deviceId];
      if (!cur) return prev;
      const updated: DevicePolicy = {
        ...cur,
        ...patch,
        revision: cur.revision + 1,
        syncState: "pending",
      };
      const cmd: DeviceCommand = {
        id: `cmd-${Date.now()}`,
        familyId: prev.activeFamilyId,
        deviceId,
        commandType: "sync_policy",
        label: `Sync policy update (rev ${updated.revision})`,
        state: "pending",
        requestedAt: now,
      };
      return {
        ...prev,
        policies: { ...prev.policies, [deviceId]: updated },
        commands: prioritizeCommandQueue(prev.commands, cmd),
        auditLogs: [
          addAudit("policy.updated", `Updated policy rev ${updated.revision} on ${dev?.deviceName ?? "device"}`),
          ...prev.auditLogs,
        ],
      };
    });
    notify("Policy update queued (awaiting device confirmation)");
  }

  function handleUpdateAppLimit(
    appId: string,
    patch: { dailyLimitMinutes?: number; approved?: boolean; blockedDuringSchool?: boolean },
  ) {
    setStore((prev) => ({
      ...prev,
      appLimits: prev.appLimits.map((a) => (a.id === appId ? { ...a, ...patch } : a)),
    }));
    notify(dataMode === "live" ? "Per-app sync awaits Android UsageStats pairing" : "App limit updated and queued for sync");
  }

  function handleToggleSchedule(scheduleId: string, enabled: boolean) {
    if (dataMode === "live") {
      const client = getFamilyGuardSupabase();
      if (!client) return;
      void runLive(() => rpcToggleSchedule(client, store.activeFamilyId, scheduleId, enabled));
      return;
    }
    setStore((prev) => ({
      ...prev,
      schedules: prev.schedules.map((s) => (s.id === scheduleId ? { ...s, enabled } : s)),
    }));
  }

  function handleAddSchedule(schedule: Omit<ScheduleProfile, "id" | "familyId">) {
    if (dataMode === "live") {
      const client = getFamilyGuardSupabase();
      if (!client) return;
      void runLive(() => rpcAddSchedule(client, store.activeFamilyId, schedule), `Schedule "${schedule.name}" added`);
      return;
    }
    setStore((prev) => ({
      ...prev,
      schedules: [
        ...prev.schedules,
        { ...schedule, id: `sch-${Date.now()}`, familyId: prev.activeFamilyId },
      ],
      auditLogs: [addAudit("schedule.created", `Created schedule "${schedule.name}"`), ...prev.auditLogs],
    }));
    notify(`Schedule "${schedule.name}" added`);
  }

  function handleToggleWebRule(ruleId: string, enabled: boolean) {
    if (dataMode === "live") {
      const client = getFamilyGuardSupabase();
      if (!client) return;
      void runLive(() => rpcToggleWebRule(client, store.activeFamilyId, ruleId, enabled));
      return;
    }
    setStore((prev) => ({
      ...prev,
      webRules: prev.webRules.map((r) => (r.id === ruleId ? { ...r, enabled } : r)),
    }));
  }

  function handleAddWebRule(domain: string) {
    if (dataMode === "live") {
      const client = getFamilyGuardSupabase();
      if (!client) return;
      void runLive(() => rpcAddWebRule(client, store.activeFamilyId, "allow_domain", domain), `Approved domain ${domain}`);
      return;
    }
    setStore((prev) => ({
      ...prev,
      webRules: [
        {
          id: `wr-${Date.now()}`,
          familyId: prev.activeFamilyId,
          ruleType: "allow_domain",
          target: domain,
          label: `Allow ${domain}`,
          enabled: true,
        },
        ...prev.webRules,
      ],
    }));
    notify(`Approved domain ${domain}`);
  }

  function handleIssueCommand(
    deviceId: string,
    type: DeviceCommand["commandType"],
    label: string,
  ) {
    if (dataMode === "live") {
      const client = getFamilyGuardSupabase();
      if (!client) return;
      void runLive(
        () => rpcIssueCommand(client, store.activeFamilyId, deviceId, type, label),
        `${label} — queued for device confirmation`,
      );
      return;
    }
    const dev = store.devices.find((d) => d.id === deviceId);
    const now = new Date().toISOString();
    const isOnline = dev?.connectionStatus === "online";
    const cmd: DeviceCommand = {
      id: `cmd-${Date.now()}`,
      familyId: store.activeFamilyId,
      deviceId,
      commandType: type,
      label,
      state: isOnline ? "acknowledged" : "pending",
      requestedAt: now,
      acknowledgedAt: isOnline ? now : undefined,
    };

    setStore((prev) => ({
      ...prev,
      devices: prev.devices.map((d) => {
        if (d.id !== deviceId) return d;
        return {
          ...d,
          ringing: type === "ring" ? true : type === "stop_ring" ? false : d.ringing,
          supportSessionActive:
            type === "start_support_session"
              ? true
              : type === "end_support_session"
                ? false
                : d.supportSessionActive,
          lastSyncAt: isOnline ? now : d.lastSyncAt,
        };
      }),
      commands: prioritizeCommandQueue(prev.commands, cmd),
      auditLogs: [addAudit(`command.${type}`, `${label} on ${dev?.deviceName ?? "device"}`), ...prev.auditLogs],
    }));
    notify(isOnline ? `${label} — acknowledged by device` : `${label} — queued (device offline)`);
  }

  function handleIssueInvitation(payload: {
    displayName: string;
    intendedRole: "guardian" | "adult" | "child";
    ageGroup: AgeGroup;
    referenceCode: string;
    pairingUrl: string;
  }): FamilyInvitation {
    const inv: FamilyInvitation = {
      id: `inv-${Date.now()}`,
      familyId: store.activeFamilyId,
      displayName: payload.displayName,
      intendedRole: payload.intendedRole,
      ageGroup: payload.ageGroup,
      referenceCode: payload.referenceCode,
      pairingUrl: payload.pairingUrl,
      expiresAt: new Date(Date.now() + 24 * 3_600_000).toISOString(),
      status: "issued",
    };
    if (dataMode === "live") {
      const client = getFamilyGuardSupabase();
      const rawToken = new URL(payload.pairingUrl).searchParams.get("token") ?? payload.referenceCode;
      if (client && store.activeFamilyId) {
        void runLive(async () => {
          const hash = await sha256Hex(rawToken);
          await rpcIssueInvitation(client, {
            familyId: store.activeFamilyId,
            displayName: payload.displayName,
            role: payload.intendedRole,
            ageGroup: payload.ageGroup,
            tokenSha256: hash,
          });
        }, `Issued live pairing invitation for ${payload.displayName}`);
      }
      return inv;
    }
    setStore((prev) => ({
      ...prev,
      invitations: [inv, ...prev.invitations],
      auditLogs: [
        addAudit("invitation.issued", `Issued single-use pairing QR for ${payload.displayName}`),
        ...prev.auditLogs,
      ],
    }));
    return inv;
  }

  function handleCompleteRelease(payload: {
    deviceId: string;
    reason: string;
    status: "release_pending" | "released";
    reference: string;
  }): ReleaseRecord {
    const dev = store.devices.find((d) => d.id === payload.deviceId);
    const mem = dev ? store.members.find((m) => m.id === dev.memberId) : undefined;
    const now = new Date().toISOString();
    const record: ReleaseRecord = {
      id: `rr-${Date.now()}`,
      familyId: store.activeFamilyId,
      deviceId: payload.deviceId,
      deviceName: dev?.deviceName ?? "Device",
      memberName: mem?.displayName ?? "Family member",
      reference: payload.reference,
      status: payload.status,
      releasedAt: now,
      guardianName: primaryGuardian?.displayName ?? "Guardian",
      reason: payload.reason,
    };
    const relCmd: DeviceCommand = {
      id: `cmd-rel-${Date.now()}`,
      familyId: store.activeFamilyId,
      deviceId: payload.deviceId,
      commandType: "release_device",
      label: `Release device (${payload.reference})`,
      state: payload.status === "released" ? "applied" : "pending",
      requestedAt: now,
      completedAt: payload.status === "released" ? now : undefined,
    };
    if (dataMode === "live") {
      const client = getFamilyGuardSupabase();
      if (client) {
        void runLive(
          () => rpcIssueCommand(client, store.activeFamilyId, payload.deviceId, "release_device", payload.reason),
          "Release queued until device confirms cleanup",
        );
      }
      return { ...record, status: "release_pending" };
    }
    setStore((prev) => ({
      ...prev,
      devices: prev.devices.map((d) =>
        d.id === payload.deviceId
          ? {
              ...d,
              enrollmentStatus: payload.status,
              releasedAt: payload.status === "released" ? now : d.releasedAt,
              ringing: false,
              supportSessionActive: false,
            }
          : d,
      ),
      commands: prioritizeCommandQueue(prev.commands, relCmd),
      releaseRecords: [record, ...prev.releaseRecords],
      auditLogs: [
        addAudit(
          payload.status === "released" ? "device.released" : "device.release_pending",
          `${payload.status === "released" ? "Confirmed release of" : "Queued release for"} ${dev?.deviceName ?? "device"} (${payload.reference})`,
        ),
        ...prev.auditLogs,
      ],
    }));
    notify(payload.status === "released" ? "Device released cleanly" : "Release queued until device reconnects");
    return record;
  }

  function handleSwitchFamily(familyId: string) {
    setSwitching(true);
    setSelectedDeviceId(null);
    setStore((prev) => ({ ...prev, activeFamilyId: familyId }));
    window.setTimeout(() => setSwitching(false), 180);
  }

  function handleCreateFamily(name: string) {
    if (dataMode === "live") {
      const client = getFamilyGuardSupabase();
      if (!client) return;
      void runLive(async () => {
        const res = await rpcCreateFamily(client, name, liveUserEmail?.split("@")[0] || "Guardian");
        setStore((prev) => ({ ...prev, activeFamilyId: res.family_id }));
      }, `Created family workspace "${name}"`);
      return;
    }
    const id = `fam-${Date.now()}`;
    setStore((prev) => ({
      ...prev,
      activeFamilyId: id,
      families: [
        ...prev.families,
        {
          id,
          name,
          timezone: "Asia/Kolkata",
          locationRetentionDays: 14,
          activityRetentionDays: 90,
          createdAt: new Date().toISOString(),
        },
      ],
      members: [
        ...prev.members,
        {
          id: `mem-${Date.now()}`,
          familyId: id,
          displayName: primaryGuardian?.displayName ?? "Primary Guardian",
          role: "primary_guardian",
          ageGroup: "adult",
          contactTail: primaryGuardian?.contactTail ?? "0000",
          locationSharingEnabled: false,
          locationConsentLabel: "Voluntary · Off",
          initials: primaryGuardian?.initials ?? "PG",
        },
      ],
    }));
    notify(`Created family workspace "${name}"`);
  }

  function handleUpdatePersonalization(patch: Partial<PersonalizationSettings>) {
    setStore((prev) => ({
      ...prev,
      personalization: { ...prev.personalization, ...patch },
    }));
  }

  function handleUpdateNotificationPref(
    key: keyof PersonalizationSettings["notifications"],
    value: boolean,
  ) {
    setStore((prev) => ({
      ...prev,
      personalization: {
        ...prev.personalization,
        notifications: { ...prev.personalization.notifications, [key]: value },
      },
    }));
  }

  function handleArchiveMember(memberId: string, archive: boolean) {
    if (dataMode === "live") {
      const client = getFamilyGuardSupabase();
      if (!client) return;
      void runLive(
        () => rpcArchiveMember(client, store.activeFamilyId, memberId, archive),
        archive ? "Member archived (history preserved)" : "Member restored",
      );
      return;
    }
    setStore((prev) => ({
      ...prev,
      members: prev.members.map((m) =>
        m.id === memberId ? { ...m, archivedAt: archive ? new Date().toISOString() : null } : m,
      ),
    }));
    notify(archive ? "Member archived (history preserved)" : "Member restored");
  }

  function handleUnlinkDevice(deviceId: string) {
    if (dataMode === "live") {
      const client = getFamilyGuardSupabase();
      if (!client) return;
      void runLive(() => rpcUnlinkDevice(client, store.activeFamilyId, deviceId), "Released device unlinked from roster");
      return;
    }
    setStore((prev) => ({
      ...prev,
      devices: prev.devices.map((d) =>
        d.id === deviceId ? { ...d, enrollmentStatus: "unlinked", unlinkedAt: new Date().toISOString() } : d,
      ),
    }));
    notify("Released device unlinked from roster");
  }

  function handleDeleteEligibleData() {
    if (dataMode === "live") {
      notify("Live audit and family records are retained safely per retention policy");
      return;
    }
    setStore((prev) => ({
      ...prev,
      devices: prev.devices.filter(
        (d) =>
          d.familyId !== prev.activeFamilyId ||
          (d.enrollmentStatus !== "released" && !d.unlinkedAt),
      ),
      auditLogs: [addAudit("data.cleaned_eligible", "Cleaned released/unlinked device placeholders"), ...prev.auditLogs],
    }));
    notify("Eligible placeholder records cleaned");
  }

  function handleResetDemoWorkspace() {
    const fresh = createInitialStore();
    setStore(fresh);
    notify("Sample Family Guard workspace restored");
  }

  function toggleThemeQuick() {
    const next = store.personalization.theme === "dark" ? "light" : "dark";
    handleUpdatePersonalization({ theme: next });
  }

  const navItems: Array<{ id: MainSection; label: string; icon: typeof Home; badge?: number }> = [
    { id: "home", label: "Home", icon: Home },
    { id: "location", label: "Family location", icon: MapPin },
    { id: "controls", label: "Device controls", icon: SlidersHorizontal },
    { id: "activity", label: "Activity", icon: Activity, badge: unreadCount || undefined },
    { id: "settings", label: "Settings", icon: Settings },
  ];

  const shellClasses = [
    "fg-shell",
    store.personalization.largeText ? "fg-large-text" : "",
    store.personalization.reducedMotion ? "fg-reduced-motion" : "",
  ]
    .filter(Boolean)
    .join(" ");

  if (dataMode === "live" && !liveUserEmail) {
    return (
      <div className={shellClasses} style={{ display: "block" }}>
        <LiveAuthGate
          error={liveError}
          onSignedIn={() => {
            setDataMode("live");
            void syncFromSupabase();
          }}
          onSwitchToDemo={() => {
            setDataMode("demo");
            setLiveError(null);
            setStore(loadStore());
          }}
        />
      </div>
    );
  }

  return (
    <div className={shellClasses}>
      {/* Desktop Sidebar */}
      <aside className="fg-sidebar" aria-label="Primary navigation">
        <div className="fg-brand">
          <div className="fg-brand-mark" aria-hidden="true">
            <Shield size={16} />
          </div>
          <span>Family Guard</span>
        </div>

        <nav className="fg-nav">
          {navItems.map(({ id, label, icon: Icon, badge }) => (
            <button
              key={id}
              type="button"
              className={`fg-nav-btn ${section === id ? "active" : ""}`}
              onClick={() => setSection(id)}
              aria-current={section === id ? "page" : undefined}
            >
              <Icon size={17} />
              <span>{label}</span>
              {badge ? <span className="fg-nav-count">{badge}</span> : null}
            </button>
          ))}
        </nav>

        <div className="fg-sidebar-foot">
          {store.families.length > 0 && (
            <select
              className="fg-family-select"
              value={store.activeFamilyId}
              onChange={(e) => handleSwitchFamily(e.target.value)}
              aria-label="Active family workspace"
            >
              {store.families.map((f) => (
                <option key={f.id} value={f.id}>{f.name}</option>
              ))}
            </select>
          )}
          <a href="./customer-web/" className="fg-sidebar-link">
            <ExternalLink size={14} />
            <span>Open companion view</span>
          </a>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="fg-main">
        <header className="fg-topbar">
          <div className="fg-topbar-title">
            <div className="fg-topbar-mobile-brand">
              <Shield size={16} color="var(--fg-gold)" />
              <span>Family Guard</span>
            </div>
            {activeFamily?.name && <span className="fg-topbar-crumb">{activeFamily.name} /</span>}
            <h1>{SECTION_LABELS[section]}</h1>
          </div>

          <div className="fg-topbar-actions">
            <button
              type="button"
              className="fg-btn fg-btn-ghost fg-btn-sm"
              onClick={toggleThemeQuick}
              aria-label="Toggle light or dark theme"
            >
              {store.personalization.theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <button
              type="button"
              className="fg-btn fg-btn-gold fg-btn-sm"
              onClick={() => setShowInvite(true)}
            >
              <Plus size={14} /> Invite
            </button>
          </div>
        </header>

        <main className="fg-content">
          <LiveAuthBanner
            mode={dataMode}
            userEmail={liveUserEmail}
            error={liveError}
            onSignedIn={() => {
              setDataMode("live");
              void syncFromSupabase();
            }}
            onSignedOut={() => {
              setLiveUserEmail(null);
              setLiveError(null);
            }}
          />
          {switching ? (
            <div className="fg-panel" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div className="fg-skeleton" style={{ width: "36%" }} />
              <div className="fg-skeleton" style={{ height: 48 }} />
              <div className="fg-skeleton" style={{ height: 48 }} />
            </div>
          ) : (
            <>
              {section === "home" && (
                <HomeView
                  store={store}
                  onSelectDevice={(d) => setSelectedDeviceId(d.id)}
                  onResolveTimeRequest={handleResolveTimeRequest}
                  onResolveSos={handleResolveSos}
                  onOpenInvite={() => setShowInvite(true)}
                  onNavigate={(s) => setSection(s)}
                />
              )}
              {section === "location" && (
                <LocationView
                  store={store}
                  onToggleMemberLocation={handleToggleMemberLocation}
                  onToggleSafeZone={handleToggleSafeZone}
                  onAddSafeZone={handleAddSafeZone}
                  onTriggerSos={handleTriggerSos}
                  onUpdateRetention={handleUpdateRetention}
                  onShareCurrentLocation={(memberId, coords) => {
                    if (dataMode === "live") {
                      const client = getFamilyGuardSupabase();
                      if (!client) return;
                      void runLive(
                        () =>
                          rpcRecordManualLocation(
                            client,
                            store.activeFamilyId,
                            memberId,
                            coords.lat,
                            coords.lng,
                            coords.accuracyM,
                            `Live fix (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`,
                          ),
                        `Updated live location (±${coords.accuracyM}m accuracy)`,
                      );
                      return;
                    }
                    const now = new Date().toISOString();
                    setStore((prev) => ({
                      ...prev,
                      members: prev.members.map((m) =>
                        m.id === memberId ? { ...m, locationSharingEnabled: true } : m,
                      ),
                      locations: [
                        {
                          id: `loc-${Date.now()}`,
                          memberId,
                          x: 50,
                          y: 45,
                          lat: coords.lat,
                          lng: coords.lng,
                          accuracyM: coords.accuracyM,
                          placeLabel: `Live fix (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`,
                          source: "manual_check_in",
                          recordedAt: now,
                        },
                        ...prev.locations.filter((l) => l.memberId !== memberId),
                      ],
                    }));
                    notify(`Updated live location (±${coords.accuracyM}m accuracy)`);
                  }}
                />
              )}
              {section === "controls" && (
                <ControlsView
                  store={store}
                  onUpdatePolicy={handleUpdatePolicy}
                  onUpdateAppLimit={handleUpdateAppLimit}
                  onToggleSchedule={handleToggleSchedule}
                  onAddSchedule={handleAddSchedule}
                  onToggleWebRule={handleToggleWebRule}
                  onAddWebRule={handleAddWebRule}
                  onIssueCommand={handleIssueCommand}
                  onOpenReleaseWizard={(d) => setReleaseTarget(d)}
                />
              )}
              {section === "activity" && (
                <ActivityView
                  store={store}
                  onMarkAllRead={() =>
                    setStore((prev) => ({
                      ...prev,
                      notifications: prev.notifications.map((n) =>
                        n.familyId === prev.activeFamilyId ? { ...n, read: true } : n,
                      ),
                    }))
                  }
                />
              )}
              {section === "settings" && (
                <SettingsView
                  store={store}
                  onUpdatePersonalization={handleUpdatePersonalization}
                  onUpdateNotificationPref={handleUpdateNotificationPref}
                  onOpenInvite={() => setShowInvite(true)}
                  onOpenReleaseWizard={(d) => setReleaseTarget(d)}
                  onCreateFamily={handleCreateFamily}
                  onSwitchFamily={handleSwitchFamily}
                  onArchiveMember={handleArchiveMember}
                  onUnlinkDevice={handleUnlinkDevice}
                  onDeleteEligibleData={handleDeleteEligibleData}
                  onResetDemoWorkspace={handleResetDemoWorkspace}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Nav (5 sections) */}
      <nav className="fg-bottomnav" aria-label="Mobile navigation">
        {navItems.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={`fg-bottomnav-btn ${section === id ? "active" : ""}`}
            onClick={() => setSection(id)}
            aria-current={section === id ? "page" : undefined}
          >
            <Icon size={18} />
            <span>{id === "location" ? "Location" : id === "controls" ? "Controls" : label}</span>
          </button>
        ))}
      </nav>

      {/* Modals & Drawers */}
      {selectedDevice && (
        <DeviceDetailDrawer
          device={selectedDevice}
          store={store}
          onClose={() => setSelectedDeviceId(null)}
          onIssueCommand={handleIssueCommand}
          onOpenControls={() => {
            setSelectedDeviceId(null);
            setSection("controls");
          }}
          onOpenReleaseWizard={(d) => {
            setSelectedDeviceId(null);
            setReleaseTarget(d);
          }}
        />
      )}

      {showInvite && (
        <EnrollmentWizard
          familyName={activeFamily?.name ?? "Family"}
          onClose={() => setShowInvite(false)}
          onIssueInvitation={handleIssueInvitation}
        />
      )}

      {releaseTarget && (
        <ReleaseWizard
          device={releaseTarget}
          member={store.members.find((m) => m.id === releaseTarget.memberId)}
          guardianName={primaryGuardian?.displayName ?? "Guardian"}
          onClose={() => setReleaseTarget(null)}
          onCompleteRelease={handleCompleteRelease}
        />
      )}

      {toast && (
        <div className="fg-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
