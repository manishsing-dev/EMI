import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import type {
  DeviceCommand,
  DevicePolicy,
  Family,
  FamilyDevice,
  FamilyGuardStore,
  FamilyMember,
  LocationSnapshot,
  SafeZone,
  ScheduleProfile,
  SosEvent,
  TimeRequest,
  TrustedContact,
  WebSafetyRule,
} from "./types";

export function isSupabaseConfigured(): boolean {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  return Boolean(url && key && key.startsWith("sb_publishable_"));
}

let cachedClient: SupabaseClient | null = null;

export function getFamilyGuardSupabase(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (cachedClient) return cachedClient;
  const url = import.meta.env.VITE_SUPABASE_URL as string;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
  const endpoint = new URL(url);
  if (
    endpoint.protocol !== "https:" &&
    !["localhost", "127.0.0.1"].includes(endpoint.hostname)
  ) {
    return null;
  }
  cachedClient = createClient(url, key, {
    auth: {
      flowType: "pkce",
      storageKey: "family-guard-auth",
      detectSessionInUrl: false,
      autoRefreshToken: true,
      persistSession: true,
    },
    realtime: {
      reconnectAfterMs: (attempt) =>
        Math.min(30_000, 500 * 2 ** Math.min(6, attempt)) + Math.random() * 400,
    },
  });
  return cachedClient;
}

export async function sha256Hex(raw: string): Promise<string> {
  const bytes = new TextEncoder().encode(raw);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function getCurrentUser(client: SupabaseClient): Promise<User | null> {
  const { data } = await client.auth.getUser();
  return data.user ?? null;
}

export async function signInParent(client: SupabaseClient, email: string, password: string) {
  const { data, error } = await client.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw error;
  return data.user;
}

export async function signUpParent(client: SupabaseClient, email: string, password: string) {
  const { data, error } = await client.auth.signUp({ email: email.trim(), password });
  if (error) throw error;
  return data.user;
}

export async function signOutParent(client: SupabaseClient) {
  await client.auth.signOut();
}

export async function fetchMyFamilies(client: SupabaseClient): Promise<Family[]> {
  const { data, error } = await client
    .from("fg_families")
    .select("*")
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => ({
    id: row.id as string,
    name: row.name as string,
    timezone: (row.timezone as string) ?? "Asia/Kolkata",
    locationRetentionDays: Number(row.location_retention_days ?? 14),
    activityRetentionDays: Number(row.activity_retention_days ?? 90),
    archivedAt: row.archived_at as string | null,
    createdAt: row.created_at as string,
  }));
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "FG";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export async function fetchFamilySnapshot(
  client: SupabaseClient,
  familyId: string,
  existingPersonalization: FamilyGuardStore["personalization"],
): Promise<Partial<FamilyGuardStore>> {
  const { data, error } = await client.rpc("fg_family_snapshot", { p_family: familyId });
  if (error) throw error;
  const s = (data ?? {}) as Record<string, any>;

  const members: FamilyMember[] = (s.members ?? []).map((m: any) => ({
    id: m.id,
    familyId: m.family_id,
    displayName: m.display_name,
    role: m.role,
    ageGroup: m.age_group,
    contactTail: m.contact_tail ?? "••••",
    photoUrl: m.photo_url ?? null,
    locationSharingEnabled: Boolean(m.location_sharing_enabled),
    locationConsentLabel: m.location_sharing_enabled
      ? m.role === "child"
        ? "Disclosed · Active"
        : "Voluntary · On"
      : m.role === "child"
        ? "Paused by guardian"
        : "Paused by member",
    locationRevokedAt: m.location_revoked_at ?? null,
    archivedAt: m.archived_at ?? null,
    initials: initialsOf(m.display_name ?? "FG"),
  }));

  const devices: FamilyDevice[] = (s.devices ?? []).map((d: any) => {
    const caps = d.capabilities ?? {};
    return {
      id: d.id,
      familyId: d.family_id,
      memberId: d.member_id,
      deviceName: d.device_name,
      manufacturer: d.manufacturer,
      model: d.model,
      androidVersion: d.android_version,
      sdkLevel: Number(d.sdk_level ?? 34),
      maskedIdentifier: d.masked_identifier ?? "••••",
      fullIdentifierLast8: String(d.masked_identifier ?? "0000").slice(-8),
      managementModel: d.management_model,
      enrollmentStatus: d.enrollment_status,
      connectionStatus: d.connection_status ?? "offline",
      batteryPct: Number(d.battery_pct ?? 0),
      batteryCharging: Boolean(d.battery_charging),
      lastSyncAt: d.last_sync_at ?? d.created_at,
      verifiedAt: d.verified_at ?? null,
      releasedAt: d.released_at ?? null,
      unlinkedAt: d.unlinked_at ?? null,
      ringing: false,
      supportSessionActive: false,
      usedMinutesToday: 0,
      capabilities: {
        screenTime: caps.screen_time ? "confirmed" : "unavailable",
        appLimits: caps.app_limits ? "confirmed" : "unavailable",
        webSafety: caps.web_safety ? "confirmed" : "unavailable",
        cameraPolicy: caps.camera_policy ? "supported" : "unavailable",
        purchaseApproval: caps.screen_time ? "supported" : "unavailable",
        locationSharing: caps.location ? "confirmed" : "unavailable",
        ringDevice: caps.ring ? "confirmed" : "unavailable",
        managedApps: caps.app_limits ? "supported" : "unavailable",
      },
    };
  });

  const policies: Record<string, DevicePolicy> = {};
  for (const p of s.policies ?? []) {
    policies[p.device_id] = {
      deviceId: p.device_id,
      dailyLimitMinutes: Number(p.daily_limit_minutes ?? 180),
      bedtimeEnabled: Boolean(p.bedtime_enabled),
      schoolModeEnabled: Boolean(p.school_mode_enabled),
      studyModeEnabled: Boolean(p.study_mode_enabled),
      focusModeEnabled: Boolean(p.focus_mode_enabled),
      installApprovalRequired: Boolean(p.install_approval_required),
      purchaseApprovalRequired: Boolean(p.purchase_approval_required),
      safeBrowsingEnabled: Boolean(p.safe_browsing_enabled),
      cameraAllowed: Boolean(p.camera_allowed),
      emergencyCallsAlwaysAllowed: true,
      pausedUntil: p.paused_until ?? null,
      revision: Number(p.revision ?? 1),
      syncState: p.sync_state ?? "pending",
      lastConfirmedAt: p.updated_at ?? null,
    };
  }

  const schedules: ScheduleProfile[] = (s.schedules ?? []).map((x: any) => ({
    id: x.id,
    familyId: x.family_id,
    name: x.name,
    type: x.profile_type,
    daysLabel: Array.isArray(x.days_of_week) ? `${x.days_of_week.length} days/wk` : "Mon–Fri",
    startTime: x.start_time,
    endTime: x.end_time,
    priority: Number(x.priority ?? 50),
    enabled: Boolean(x.enabled),
    targetMemberIds: [],
  }));

  const webRules: WebSafetyRule[] = (s.web_rules ?? []).map((w: any) => ({
    id: w.id,
    familyId: w.family_id,
    ruleType: w.rule_type,
    target: w.target,
    label: w.target,
    enabled: Boolean(w.enabled),
  }));

  const safeZones: SafeZone[] = (s.safe_zones ?? []).map((z: any, i: number) => ({
    id: z.id,
    familyId: z.family_id,
    name: z.name,
    zoneType: z.zone_type,
    x: 25 + ((i * 22) % 55),
    y: 25 + ((i * 19) % 45),
    radiusM: Number(z.radius_m ?? 200),
    notifyArrival: Boolean(z.notify_arrival),
    notifyDeparture: Boolean(z.notify_departure),
    enabled: Boolean(z.enabled),
  }));

  const locations: LocationSnapshot[] = (s.locations ?? []).map((l: any, i: number) => ({
    id: l.id,
    memberId: l.member_id,
    deviceId: l.device_id ?? undefined,
    x: 30 + ((i * 18) % 48),
    y: 30 + ((i * 15) % 40),
    lat: Number(l.lat),
    lng: Number(l.lng),
    accuracyM: Number(l.accuracy_m ?? 0),
    placeLabel: l.place_label ?? `${Number(l.lat).toFixed(4)}, ${Number(l.lng).toFixed(4)}`,
    source: l.source ?? "permission_granted",
    recordedAt: l.recorded_at,
  }));

  const timeRequests: TimeRequest[] = (s.time_requests ?? []).map((r: any) => ({
    id: r.id,
    familyId: r.family_id,
    memberId: r.member_id,
    deviceId: r.device_id,
    requestedMinutes: Number(r.requested_minutes),
    appLabel: r.app_label ?? "App",
    reason: r.reason ?? "",
    status: r.status,
    createdAt: r.created_at,
    resolvedAt: r.resolved_at ?? undefined,
  }));

  const trustedContacts: TrustedContact[] = (s.trusted_contacts ?? []).map((c: any) => ({
    id: c.id,
    familyId: c.family_id,
    name: c.name,
    relationship: c.relationship,
    phoneTail: c.phone_tail,
    isPrimary: Boolean(c.is_primary),
  }));

  const sosEvents: SosEvent[] = (s.sos_events ?? []).map((e: any) => ({
    id: e.id,
    familyId: e.family_id,
    memberId: e.member_id,
    deviceId: e.device_id ?? undefined,
    status: e.status,
    note: e.note ?? "",
    placeLabel: e.lat != null ? `${Number(e.lat).toFixed(4)}, ${Number(e.lng).toFixed(4)}` : "Location unavailable",
    triggeredAt: e.triggered_at,
    resolvedAt: e.resolved_at ?? undefined,
  }));

  const commands: DeviceCommand[] = (s.commands ?? []).map((c: any) => ({
    id: c.id,
    familyId: c.family_id,
    deviceId: c.device_id,
    commandType: c.command_type,
    label: c.reason || String(c.command_type).replace(/_/g, " "),
    state: c.state,
    reason: c.reason ?? undefined,
    requestedAt: c.requested_at,
    acknowledgedAt: c.acknowledged_at ?? undefined,
    completedAt: c.completed_at ?? undefined,
  }));

  const auditLogs = (s.audit_logs ?? []).map((a: any) => ({
    id: a.id,
    familyId: a.family_id,
    actorName: a.actor_role,
    actorRole: a.actor_role,
    eventType: a.event_type,
    summary: a.summary,
    timestamp: a.created_at,
  }));

  return {
    activeFamilyId: familyId,
    members,
    devices,
    policies,
    schedules,
    webRules,
    safeZones,
    locations,
    timeRequests,
    trustedContacts,
    sosEvents,
    commands,
    auditLogs,
    personalization: existingPersonalization,
  };
}

export function createEmptyStore(personalization: FamilyGuardStore["personalization"]): FamilyGuardStore {
  return {
    version: 1,
    activeFamilyId: "",
    families: [],
    members: [],
    devices: [],
    policies: {},
    appLimits: [],
    schedules: [],
    webRules: [],
    safeZones: [],
    locations: [],
    timeRequests: [],
    trustedContacts: [],
    sosEvents: [],
    commands: [],
    invitations: [],
    releaseRecords: [],
    notifications: [],
    auditLogs: [],
    personalization,
  };
}

export async function rpcCreateFamily(client: SupabaseClient, name: string, guardianName: string) {
  const { data, error } = await client.rpc("fg_create_family", { p_name: name, p_guardian_name: guardianName });
  if (error) throw error;
  return data as { family_id: string; member_id: string };
}

export async function rpcIssueInvitation(
  client: SupabaseClient,
  params: { familyId: string; displayName: string; role: "guardian" | "adult" | "child"; ageGroup: string; tokenSha256: string; expiresHours?: number },
) {
  const { data, error } = await client.rpc("fg_issue_invitation", {
    p_family: params.familyId,
    p_display_name: params.displayName,
    p_role: params.role,
    p_age_group: params.ageGroup,
    p_token_sha256: params.tokenSha256,
    p_expires_hours: params.expiresHours ?? 24,
  });
  if (error) throw error;
  return data as { invitation_id: string; member_id: string; expires_at: string };
}

export async function rpcUpdatePolicy(
  client: SupabaseClient,
  familyId: string,
  deviceId: string,
  policy: DevicePolicy,
) {
  const { data, error } = await client.rpc("fg_update_policy", {
    p_family: familyId,
    p_device: deviceId,
    p_daily_limit_minutes: policy.dailyLimitMinutes,
    p_bedtime_enabled: policy.bedtimeEnabled,
    p_school_mode_enabled: policy.schoolModeEnabled,
    p_safe_browsing_enabled: policy.safeBrowsingEnabled,
    p_install_approval_required: policy.installApprovalRequired,
  });
  if (error) throw error;
  return data;
}

export async function rpcIssueCommand(
  client: SupabaseClient,
  familyId: string,
  deviceId: string,
  commandType: DeviceCommand["commandType"],
  reason: string,
) {
  const { data, error } = await client.rpc("fg_issue_command", {
    p_family: familyId,
    p_device: deviceId,
    p_command_type: commandType,
    p_reason: reason,
  });
  if (error) throw error;
  return data as { command_id: string; state: DeviceCommand["state"] };
}

export async function rpcResolveTimeRequest(
  client: SupabaseClient,
  familyId: string,
  requestId: string,
  status: "approved" | "denied",
) {
  const { error } = await client.rpc("fg_resolve_time_request", {
    p_family: familyId,
    p_request_id: requestId,
    p_status: status,
  });
  if (error) throw error;
}

export async function rpcSetMemberLocationSharing(
  client: SupabaseClient,
  familyId: string,
  memberId: string,
  enabled: boolean,
) {
  const { error } = await client.rpc("fg_set_member_location_sharing", {
    p_family: familyId,
    p_member_id: memberId,
    p_enabled: enabled,
  });
  if (error) throw error;
}

export async function rpcRecordManualLocation(
  client: SupabaseClient,
  familyId: string,
  memberId: string,
  lat: number,
  lng: number,
  accuracyM: number,
  placeLabel?: string,
) {
  const { error } = await client.rpc("fg_record_manual_location", {
    p_family: familyId,
    p_member_id: memberId,
    p_lat: lat,
    p_lng: lng,
    p_accuracy_m: accuracyM,
    p_place_label: placeLabel ?? null,
  });
  if (error) throw error;
}

export async function rpcAddSafeZone(
  client: SupabaseClient,
  familyId: string,
  zone: Omit<SafeZone, "id" | "familyId"> & { lat?: number; lng?: number },
) {
  const { error } = await client.rpc("fg_add_safe_zone", {
    p_family: familyId,
    p_name: zone.name,
    p_zone_type: zone.zoneType,
    p_lat: zone.lat ?? 28.6139,
    p_lng: zone.lng ?? 77.209,
    p_radius_m: zone.radiusM,
    p_notify_arrival: zone.notifyArrival,
    p_notify_departure: zone.notifyDeparture,
  });
  if (error) throw error;
}

export async function rpcUpdateSafeZone(
  client: SupabaseClient,
  familyId: string,
  zoneId: string,
  field: "enabled" | "notifyArrival" | "notifyDeparture",
  value: boolean,
) {
  const mapped =
    field === "notifyArrival" ? "notify_arrival" : field === "notifyDeparture" ? "notify_departure" : "enabled";
  const { error } = await client.rpc("fg_update_safe_zone", {
    p_family: familyId,
    p_zone_id: zoneId,
    p_field: mapped,
    p_value: value,
  });
  if (error) throw error;
}

export async function rpcAddSchedule(
  client: SupabaseClient,
  familyId: string,
  schedule: Omit<ScheduleProfile, "id" | "familyId">,
) {
  const { error } = await client.rpc("fg_add_schedule", {
    p_family: familyId,
    p_name: schedule.name,
    p_profile_type: schedule.type,
    p_start_time: schedule.startTime,
    p_end_time: schedule.endTime,
    p_priority: schedule.priority,
  });
  if (error) throw error;
}

export async function rpcToggleSchedule(client: SupabaseClient, familyId: string, scheduleId: string, enabled: boolean) {
  const { error } = await client.rpc("fg_toggle_schedule", {
    p_family: familyId,
    p_schedule_id: scheduleId,
    p_enabled: enabled,
  });
  if (error) throw error;
}

export async function rpcAddWebRule(
  client: SupabaseClient,
  familyId: string,
  ruleType: WebSafetyRule["ruleType"],
  target: string,
) {
  const { error } = await client.rpc("fg_add_web_rule", {
    p_family: familyId,
    p_rule_type: ruleType,
    p_target: target,
  });
  if (error) throw error;
}

export async function rpcToggleWebRule(client: SupabaseClient, familyId: string, ruleId: string, enabled: boolean) {
  const { error } = await client.rpc("fg_toggle_web_rule", {
    p_family: familyId,
    p_rule_id: ruleId,
    p_enabled: enabled,
  });
  if (error) throw error;
}

export async function rpcTriggerSos(client: SupabaseClient, familyId: string, memberId: string, note: string) {
  const { error } = await client.rpc("fg_guardian_trigger_sos", {
    p_family: familyId,
    p_member_id: memberId,
    p_note: note,
  });
  if (error) throw error;
}

export async function rpcResolveSos(client: SupabaseClient, familyId: string, sosId: string) {
  const { error } = await client.rpc("fg_resolve_sos", {
    p_family: familyId,
    p_sos_id: sosId,
  });
  if (error) throw error;
}

export async function rpcUpdateRetention(client: SupabaseClient, familyId: string, days: number) {
  const { error } = await client.rpc("fg_update_retention", {
    p_family: familyId,
    p_location_days: days,
  });
  if (error) throw error;
}

export async function rpcArchiveMember(client: SupabaseClient, familyId: string, memberId: string, archive: boolean) {
  const { error } = await client.rpc("fg_archive_member", {
    p_family: familyId,
    p_member_id: memberId,
    p_archive: archive,
  });
  if (error) throw error;
}

export async function rpcUnlinkDevice(client: SupabaseClient, familyId: string, deviceId: string) {
  const { error } = await client.rpc("fg_unlink_device", {
    p_family: familyId,
    p_device_id: deviceId,
  });
  if (error) throw error;
}

export function subscribeFamilyRealtime(
  client: SupabaseClient,
  familyId: string,
  onChange: () => void,
): () => void {
  const tables = [
    "fg_members",
    "fg_devices",
    "fg_policies",
    "fg_safe_zones",
    "fg_schedule_profiles",
    "fg_web_safety_rules",
    "fg_location_shares",
    "fg_time_requests",
    "fg_sos_events",
    "fg_device_commands",
    "fg_audit_logs",
  ];
  let channel = client.channel(`fg-family-${familyId}`);
  for (const table of tables) {
    channel = channel.on(
      "postgres_changes",
      { event: "*", schema: "public", table, filter: `family_id=eq.${familyId}` },
      onChange,
    );
  }
  channel.subscribe();
  return () => {
    void client.removeChannel(channel);
  };
}
