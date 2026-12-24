import type {
  CapabilitySupport,
  CommandState,
  DeviceCommand,
  EnrollmentStatus,
  FamilyDevice,
  FamilyGuardStore,
  FamilyMember,
  LocationSnapshot,
  MemberRole,
  ScheduleProfile,
} from "./types";

export const FG_STORAGE_KEY = "family-guard-store-v1";

export const ROLE_LABELS: Record<MemberRole, string> = {
  primary_guardian: "Primary guardian",
  guardian: "Guardian",
  adult: "Adult member",
  child: "Supervised child",
};

export const ENROLLMENT_LABELS: Record<EnrollmentStatus, string> = {
  not_enrolled: "Not enrolled",
  invitation_pending: "Invitation sent",
  awaiting_consent: "Awaiting consent",
  awaiting_verification: "Awaiting verification",
  enrolled_verified: "Verified",
  enrollment_failed: "Setup failed",
  release_pending: "Release pending",
  released: "Released",
  unlinked: "Unlinked",
};

export const COMMAND_STATE_LABELS: Record<CommandState, string> = {
  requested: "Requested",
  pending: "Pending",
  acknowledged: "Acknowledged",
  applied: "Applied",
  failed: "Failed",
  expired: "Expired",
  cancelled: "Cancelled",
  unsupported: "Unsupported",
};

export const CAPABILITY_LABELS: Record<CapabilitySupport, string> = {
  supported: "Supported",
  unavailable: "Unavailable",
  pending: "Pending",
  confirmed: "Confirmed",
};

export function createInitialStore(): FamilyGuardStore {
  const now = Date.now();
  const minsAgo = (m: number) => new Date(now - m * 60_000).toISOString();
  const hoursAgo = (h: number) => new Date(now - h * 3_600_000).toISOString();
  const hoursAhead = (h: number) => new Date(now + h * 3_600_000).toISOString();

  return {
    version: 1,
    activeFamilyId: "fam-sharma",
    families: [
      {
        id: "fam-sharma",
        name: "Sharma Family",
        timezone: "Asia/Kolkata",
        locationRetentionDays: 14,
        activityRetentionDays: 90,
        createdAt: "2026-09-12T08:00:00.000Z",
      },
      {
        id: "fam-grandparents",
        name: "Parents Household",
        timezone: "Asia/Kolkata",
        locationRetentionDays: 7,
        activityRetentionDays: 60,
        createdAt: "2026-10-03T10:30:00.000Z",
      },
    ],
    members: [
      {
        id: "mem-aarav",
        familyId: "fam-sharma",
        displayName: "Rohan Sharma",
        role: "primary_guardian",
        ageGroup: "adult",
        contactTail: "4821",
        locationSharingEnabled: true,
        locationConsentLabel: "Voluntary · On",
        initials: "RS",
      },
      {
        id: "mem-priya",
        familyId: "fam-sharma",
        displayName: "Priya Sharma",
        role: "guardian",
        ageGroup: "adult",
        contactTail: "9034",
        locationSharingEnabled: true,
        locationConsentLabel: "Voluntary · On",
        initials: "PS",
      },
      {
        id: "mem-ananya",
        familyId: "fam-sharma",
        displayName: "Ananya Sharma",
        role: "child",
        ageGroup: "teen_13_17",
        contactTail: "1120",
        locationSharingEnabled: true,
        locationConsentLabel: "Disclosed · Active",
        initials: "AS",
      },
      {
        id: "mem-kabir",
        familyId: "fam-sharma",
        displayName: "Kabir Sharma",
        role: "child",
        ageGroup: "under_13",
        contactTail: "3389",
        locationSharingEnabled: true,
        locationConsentLabel: "Disclosed · Active",
        initials: "KS",
      },
      {
        id: "mem-neha",
        familyId: "fam-sharma",
        displayName: "Neha Verma",
        role: "adult",
        ageGroup: "adult",
        contactTail: "7745",
        locationSharingEnabled: false,
        locationConsentLabel: "Paused by member",
        locationRevokedAt: hoursAgo(6),
        initials: "NV",
      },
      {
        id: "mem-dad",
        familyId: "fam-grandparents",
        displayName: "Rajesh Sharma",
        role: "primary_guardian",
        ageGroup: "adult",
        contactTail: "6602",
        locationSharingEnabled: true,
        locationConsentLabel: "Voluntary · On",
        initials: "RJ",
      },
    ],
    devices: [
      {
        id: "dev-ananya",
        familyId: "fam-sharma",
        memberId: "mem-ananya",
        deviceName: "Ananya's Pixel 8a",
        manufacturer: "Google",
        model: "Pixel 8a",
        androidVersion: "15",
        sdkLevel: 35,
        maskedIdentifier: "•••• •••• 7C4F",
        fullIdentifierLast8: "9A217C4F",
        managementModel: "supervised_child",
        enrollmentStatus: "enrolled_verified",
        connectionStatus: "online",
        batteryPct: 74,
        batteryCharging: false,
        lastSyncAt: minsAgo(2),
        verifiedAt: "2026-09-14T11:20:00.000Z",
        ringing: false,
        supportSessionActive: false,
        usedMinutesToday: 96,
        capabilities: {
          screenTime: "confirmed",
          appLimits: "confirmed",
          webSafety: "confirmed",
          cameraPolicy: "supported",
          purchaseApproval: "confirmed",
          locationSharing: "confirmed",
          ringDevice: "confirmed",
          managedApps: "supported",
        },
      },
      {
        id: "dev-kabir",
        familyId: "fam-sharma",
        memberId: "mem-kabir",
        deviceName: "Kabir's Galaxy Tab A9",
        manufacturer: "Samsung",
        model: "Galaxy Tab A9",
        androidVersion: "14",
        sdkLevel: 34,
        maskedIdentifier: "•••• •••• 2B81",
        fullIdentifierLast8: "4F102B81",
        managementModel: "supervised_child",
        enrollmentStatus: "enrolled_verified",
        connectionStatus: "stale",
        batteryPct: 19,
        batteryCharging: false,
        lastSyncAt: minsAgo(48),
        verifiedAt: "2026-09-20T15:10:00.000Z",
        ringing: false,
        supportSessionActive: false,
        usedMinutesToday: 112,
        capabilities: {
          screenTime: "confirmed",
          appLimits: "confirmed",
          webSafety: "pending",
          cameraPolicy: "supported",
          purchaseApproval: "supported",
          locationSharing: "confirmed",
          ringDevice: "supported",
          managedApps: "supported",
        },
      },
      {
        id: "dev-priya",
        familyId: "fam-sharma",
        memberId: "mem-priya",
        deviceName: "Priya's OnePlus 12",
        manufacturer: "OnePlus",
        model: "OnePlus 12",
        androidVersion: "15",
        sdkLevel: 35,
        maskedIdentifier: "•••• •••• 5E09",
        fullIdentifierLast8: "8D335E09",
        managementModel: "voluntary_companion",
        enrollmentStatus: "enrolled_verified",
        connectionStatus: "online",
        batteryPct: 88,
        batteryCharging: true,
        lastSyncAt: minsAgo(4),
        verifiedAt: "2026-09-12T09:05:00.000Z",
        ringing: false,
        supportSessionActive: false,
        usedMinutesToday: 0,
        capabilities: {
          screenTime: "unavailable",
          appLimits: "unavailable",
          webSafety: "unavailable",
          cameraPolicy: "unavailable",
          purchaseApproval: "unavailable",
          locationSharing: "confirmed",
          ringDevice: "confirmed",
          managedApps: "unavailable",
        },
      },
      {
        id: "dev-neha",
        familyId: "fam-sharma",
        memberId: "mem-neha",
        deviceName: "Neha's Galaxy S24",
        manufacturer: "Samsung",
        model: "Galaxy S24",
        androidVersion: "14",
        sdkLevel: 34,
        maskedIdentifier: "•••• •••• 9D12",
        fullIdentifierLast8: "3C779D12",
        managementModel: "voluntary_companion",
        enrollmentStatus: "enrolled_verified",
        connectionStatus: "offline",
        batteryPct: 52,
        batteryCharging: false,
        lastSyncAt: hoursAgo(6),
        verifiedAt: "2026-10-08T14:00:00.000Z",
        ringing: false,
        supportSessionActive: false,
        usedMinutesToday: 0,
        capabilities: {
          screenTime: "unavailable",
          appLimits: "unavailable",
          webSafety: "unavailable",
          cameraPolicy: "unavailable",
          purchaseApproval: "unavailable",
          locationSharing: "pending",
          ringDevice: "supported",
          managedApps: "unavailable",
        },
      },
      {
        id: "dev-dad",
        familyId: "fam-grandparents",
        memberId: "mem-dad",
        deviceName: "Rajesh's Moto G85",
        manufacturer: "Motorola",
        model: "Moto G85",
        androidVersion: "14",
        sdkLevel: 34,
        maskedIdentifier: "•••• •••• 4A60",
        fullIdentifierLast8: "7B194A60",
        managementModel: "voluntary_companion",
        enrollmentStatus: "enrolled_verified",
        connectionStatus: "online",
        batteryPct: 64,
        batteryCharging: false,
        lastSyncAt: minsAgo(9),
        verifiedAt: "2026-10-03T11:00:00.000Z",
        ringing: false,
        supportSessionActive: false,
        usedMinutesToday: 0,
        capabilities: {
          screenTime: "unavailable",
          appLimits: "unavailable",
          webSafety: "unavailable",
          cameraPolicy: "unavailable",
          purchaseApproval: "unavailable",
          locationSharing: "confirmed",
          ringDevice: "confirmed",
          managedApps: "unavailable",
        },
      },
    ],
    policies: {
      "dev-ananya": {
        deviceId: "dev-ananya",
        dailyLimitMinutes: 180,
        bedtimeEnabled: true,
        schoolModeEnabled: true,
        studyModeEnabled: false,
        focusModeEnabled: false,
        installApprovalRequired: true,
        purchaseApprovalRequired: true,
        safeBrowsingEnabled: true,
        cameraAllowed: true,
        emergencyCallsAlwaysAllowed: true,
        revision: 14,
        syncState: "applied",
        lastConfirmedAt: minsAgo(2),
      },
      "dev-kabir": {
        deviceId: "dev-kabir",
        dailyLimitMinutes: 120,
        bedtimeEnabled: true,
        schoolModeEnabled: true,
        studyModeEnabled: true,
        focusModeEnabled: false,
        installApprovalRequired: true,
        purchaseApprovalRequired: true,
        safeBrowsingEnabled: true,
        cameraAllowed: true,
        emergencyCallsAlwaysAllowed: true,
        revision: 9,
        syncState: "pending",
        lastConfirmedAt: minsAgo(48),
      },
    },
    appLimits: [
      { id: "al-1", deviceId: "dev-ananya", appName: "YouTube", category: "Video", dailyLimitMinutes: 45, usedMinutesToday: 31, approved: true, blockedDuringSchool: true },
      { id: "al-2", deviceId: "dev-ananya", appName: "Instagram", category: "Social", dailyLimitMinutes: 30, usedMinutesToday: 28, approved: true, blockedDuringSchool: true },
      { id: "al-3", deviceId: "dev-ananya", appName: "Khan Academy", category: "Education", dailyLimitMinutes: 120, usedMinutesToday: 24, approved: true, blockedDuringSchool: false },
      { id: "al-4", deviceId: "dev-ananya", appName: "Roblox", category: "Games", dailyLimitMinutes: 30, usedMinutesToday: 13, approved: true, blockedDuringSchool: true },
      { id: "al-5", deviceId: "dev-kabir", appName: "YouTube Kids", category: "Video", dailyLimitMinutes: 40, usedMinutesToday: 39, approved: true, blockedDuringSchool: true },
      { id: "al-6", deviceId: "dev-kabir", appName: "Minecraft", category: "Games", dailyLimitMinutes: 45, usedMinutesToday: 44, approved: true, blockedDuringSchool: true },
      { id: "al-7", deviceId: "dev-kabir", appName: "Duolingo", category: "Education", dailyLimitMinutes: 60, usedMinutesToday: 19, approved: true, blockedDuringSchool: false },
    ],
    schedules: [
      { id: "sch-school", familyId: "fam-sharma", name: "School hours", type: "school", daysLabel: "Mon–Fri", startTime: "08:00", endTime: "14:30", priority: 80, enabled: true, targetMemberIds: ["mem-ananya", "mem-kabir"] },
      { id: "sch-homework", familyId: "fam-sharma", name: "Homework focus", type: "homework", daysLabel: "Mon–Thu", startTime: "16:30", endTime: "18:00", priority: 70, enabled: true, targetMemberIds: ["mem-ananya", "mem-kabir"] },
      { id: "sch-bedtime", familyId: "fam-sharma", name: "Bedtime quiet", type: "bedtime", daysLabel: "Sun–Thu", startTime: "21:30", endTime: "06:45", priority: 95, enabled: true, targetMemberIds: ["mem-ananya", "mem-kabir"] },
      { id: "sch-weekend", familyId: "fam-sharma", name: "Weekend balance", type: "weekend", daysLabel: "Sat–Sun", startTime: "09:00", endTime: "21:00", priority: 40, enabled: true, targetMemberIds: ["mem-ananya", "mem-kabir"] },
      { id: "sch-holiday", familyId: "fam-sharma", name: "Holiday mode", type: "holiday", daysLabel: "Custom", startTime: "09:30", endTime: "22:00", priority: 30, enabled: false, targetMemberIds: ["mem-ananya", "mem-kabir"] },
    ],
    webRules: [
      { id: "wr-1", familyId: "fam-sharma", ruleType: "category_block", target: "adult_content", label: "Block adult & explicit websites", enabled: true },
      { id: "wr-2", familyId: "fam-sharma", ruleType: "category_block", target: "gambling", label: "Block gambling & betting sites", enabled: true },
      { id: "wr-3", familyId: "fam-sharma", ruleType: "allow_domain", target: "khanacademy.org", label: "Allow khanacademy.org", enabled: true },
      { id: "wr-4", familyId: "fam-sharma", ruleType: "allow_domain", target: "wikipedia.org", label: "Allow wikipedia.org", enabled: true },
      { id: "wr-5", familyId: "fam-sharma", ruleType: "school_schedule", target: "social_media", label: "Pause social sites during school hours", enabled: true },
    ],
    safeZones: [
      { id: "sz-home", familyId: "fam-sharma", name: "Home", zoneType: "home", x: 34, y: 58, radiusM: 200, notifyArrival: true, notifyDeparture: true, enabled: true },
      { id: "sz-school", familyId: "fam-sharma", name: "National Public School", zoneType: "school", x: 66, y: 31, radiusM: 250, notifyArrival: true, notifyDeparture: true, enabled: true },
      { id: "sz-sports", familyId: "fam-sharma", name: "Badminton Academy", zoneType: "activities", x: 74, y: 69, radiusM: 180, notifyArrival: true, notifyDeparture: false, enabled: true },
    ],
    locations: [
      {
        id: "loc-ananya",
        memberId: "mem-ananya",
        deviceId: "dev-ananya",
        x: 66,
        y: 31,
        lat: 12.9716,
        lng: 77.5946,
        accuracyM: 14,
        placeLabel: "National Public School",
        zoneName: "National Public School",
        source: "permission_granted",
        recordedAt: minsAgo(2),
        trail: [
          { x: 34, y: 58, time: "07:35" },
          { x: 46, y: 49, time: "07:48" },
          { x: 58, y: 39, time: "07:55" },
          { x: 66, y: 31, time: "08:02" },
        ],
      },
      {
        id: "loc-kabir",
        memberId: "mem-kabir",
        deviceId: "dev-kabir",
        x: 34,
        y: 58,
        lat: 12.9589,
        lng: 77.5812,
        accuracyM: 32,
        placeLabel: "Home (last seen 48 min ago)",
        zoneName: "Home",
        source: "permission_granted",
        recordedAt: minsAgo(48),
        trail: [
          { x: 34, y: 58, time: "08:15" },
        ],
      },
      {
        id: "loc-priya",
        memberId: "mem-priya",
        deviceId: "dev-priya",
        x: 24,
        y: 33,
        lat: 12.9801,
        lng: 77.5718,
        accuracyM: 18,
        placeLabel: "MG Road Workspace",
        source: "permission_granted",
        recordedAt: minsAgo(4),
      },
      {
        id: "loc-aarav",
        memberId: "mem-aarav",
        x: 36,
        y: 57,
        lat: 12.9591,
        lng: 77.5819,
        accuracyM: 11,
        placeLabel: "Home",
        zoneName: "Home",
        source: "permission_granted",
        recordedAt: minsAgo(1),
      },
    ],
    timeRequests: [
      {
        id: "tr-1",
        familyId: "fam-sharma",
        memberId: "mem-kabir",
        deviceId: "dev-kabir",
        requestedMinutes: 30,
        appLabel: "Minecraft",
        reason: "Finishing school build project with class partner",
        status: "pending",
        createdAt: minsAgo(11),
      },
      {
        id: "tr-2",
        familyId: "fam-sharma",
        memberId: "mem-ananya",
        deviceId: "dev-ananya",
        requestedMinutes: 20,
        appLabel: "YouTube",
        reason: "Science revision video before test",
        status: "approved",
        createdAt: hoursAgo(14),
        resolvedAt: hoursAgo(13.8),
      },
    ],
    trustedContacts: [
      { id: "tc-1", familyId: "fam-sharma", name: "Rohan Sharma", relationship: "Father · Primary guardian", phoneTail: "4821", isPrimary: true },
      { id: "tc-2", familyId: "fam-sharma", name: "Priya Sharma", relationship: "Mother · Guardian", phoneTail: "9034", isPrimary: false },
      { id: "tc-3", familyId: "fam-sharma", name: "Rajesh Sharma", relationship: "Grandfather", phoneTail: "6602", isPrimary: false },
    ],
    sosEvents: [],
    commands: [
      {
        id: "cmd-1",
        familyId: "fam-sharma",
        deviceId: "dev-ananya",
        commandType: "sync_policy",
        label: "Sync school-hours schedule (rev 14)",
        state: "applied",
        requestedAt: minsAgo(5),
        acknowledgedAt: minsAgo(3),
        completedAt: minsAgo(2),
      },
      {
        id: "cmd-2",
        familyId: "fam-sharma",
        deviceId: "dev-kabir",
        commandType: "sync_policy",
        label: "Sync bedtime & web safety (rev 9)",
        state: "pending",
        requestedAt: minsAgo(19),
      },
      {
        id: "cmd-3",
        familyId: "fam-sharma",
        deviceId: "dev-ananya",
        commandType: "refresh_status",
        label: "Refresh battery & sync status",
        state: "acknowledged",
        requestedAt: minsAgo(25),
        acknowledgedAt: minsAgo(24),
        completedAt: minsAgo(24),
      },
    ],
    notifications: [
      {
        id: "n-1",
        familyId: "fam-sharma",
        category: "requests",
        title: "Kabir requested +30 min on Minecraft",
        body: "Finishing school build project with class partner.",
        severity: "warning",
        timestamp: minsAgo(11),
        read: false,
        dedupeKey: "req-tr-1",
      },
      {
        id: "n-2",
        familyId: "fam-sharma",
        category: "devices",
        title: "Low battery on Kabir's Galaxy Tab A9",
        body: "Battery at 19% and last checked in 48 minutes ago.",
        severity: "warning",
        timestamp: minsAgo(46),
        read: false,
        dedupeKey: "bat-dev-kabir-19",
      },
      {
        id: "n-3",
        familyId: "fam-sharma",
        category: "location",
        title: "Ananya arrived at National Public School",
        body: "Shared location confirmed inside safe zone (14m accuracy).",
        severity: "info",
        timestamp: hoursAgo(2),
        read: true,
        dedupeKey: "sz-ananya-school-arr",
      },
      {
        id: "n-4",
        familyId: "fam-sharma",
        category: "policies",
        title: "Policy revision 14 applied on Ananya's Pixel 8a",
        body: "Device confirmed school hours and safe browsing rules.",
        severity: "info",
        timestamp: minsAgo(2),
        read: true,
        dedupeKey: "pol-ananya-14",
      },
    ],
    auditLogs: [
      { id: "aud-1", familyId: "fam-sharma", actorName: "Rohan Sharma", actorRole: "primary_guardian", eventType: "policy.synced", summary: "School hours schedule confirmed on Ananya's Pixel 8a", timestamp: minsAgo(2) },
      { id: "aud-2", familyId: "fam-sharma", actorName: "Neha Verma", actorRole: "adult", eventType: "location.revoked", summary: "Adult member paused their voluntary location sharing", timestamp: hoursAgo(6) },
      { id: "aud-3", familyId: "fam-sharma", actorName: "Priya Sharma", actorRole: "guardian", eventType: "request.approved", summary: "Approved +20 min on YouTube for Ananya", timestamp: hoursAgo(13.8) },
      { id: "aud-4", familyId: "fam-sharma", actorName: "Rohan Sharma", actorRole: "primary_guardian", eventType: "safe_zone.updated", summary: "Enabled arrival alerts for Badminton Academy", timestamp: hoursAgo(26) },
    ],
    invitations: [
      {
        id: "inv-1",
        familyId: "fam-sharma",
        displayName: "Backup Study Phone",
        intendedRole: "child",
        ageGroup: "teen_13_17",
        referenceCode: "FG-8841-K9",
        pairingUrl: "https://familyguard.app/pair?ref=FG-8841-K9",
        expiresAt: hoursAhead(18),
        status: "issued",
      },
    ],
    releaseRecords: [],
    personalization: {
      theme: "system",
      timeFormat: "12h",
      language: "English",
      reducedMotion: false,
      largeText: false,
      childFamilyWallpaper: false,
      notifications: {
        safeZoneArrival: true,
        safeZoneDeparture: true,
        lowBattery: true,
        deviceOffline: true,
        screenTimeLimit: true,
        timeRequests: true,
        enrollmentEvents: true,
        policyChanges: true,
        releaseConfirmation: true,
        emergencySos: true,
      },
    },
  };
}

export function loadStore(): FamilyGuardStore {
  try {
    const raw = localStorage.getItem(FG_STORAGE_KEY);
    if (!raw) return createInitialStore();
    const parsed = JSON.parse(raw) as FamilyGuardStore;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.families) || !parsed.families.length) {
      return createInitialStore();
    }
    return parsed;
  } catch {
    return createInitialStore();
  }
}

export function saveStore(store: FamilyGuardStore): void {
  try {
    localStorage.setItem(FG_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota errors
  }
}

export function formatRelativeTime(iso: string, nowMs = Date.now()): string {
  const diffSec = Math.max(0, Math.round((nowMs - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return "Just now";
  const mins = Math.round(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  return `${days}d ago`;
}

export function formatClock(iso: string, fmt: "12h" | "24h"): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: fmt === "12h",
  });
}

export function formatMinutes(mins: number): string {
  const clamped = Math.max(0, Math.round(mins));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  if (!h) return `${m}m`;
  if (!m) return `${h}h`;
  return `${h}h ${m}m`;
}

export function classifyLocationFreshness(
  member: FamilyMember,
  snapshot: LocationSnapshot | undefined,
  nowMs = Date.now(),
): { state: "live" | "stale" | "paused" | "unavailable"; label: string } {
  if (!member.locationSharingEnabled) {
    return { state: "paused", label: member.role === "child" ? "Paused by guardian" : "Paused by member" };
  }
  if (!snapshot) {
    return { state: "unavailable", label: "Location unavailable" };
  }
  const ageMin = (nowMs - new Date(snapshot.recordedAt).getTime()) / 60_000;
  if (ageMin <= 15) return { state: "live", label: `Live · ${formatRelativeTime(snapshot.recordedAt, nowMs)}` };
  return { state: "stale", label: `Stale · ${formatRelativeTime(snapshot.recordedAt, nowMs)}` };
}

export function canApplyChildControls(member: FamilyMember | undefined): boolean {
  return Boolean(member && member.role === "child");
}

export function detectScheduleConflicts(schedules: ScheduleProfile[]): string[] {
  const active = schedules.filter((s) => s.enabled);
  const conflicts: string[] = [];
  const toMin = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    return h * 60 + m;
  };
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i];
      const b = active[j];
      const sameDayGroup = a.daysLabel === b.daysLabel;
      if (!sameDayGroup) continue;
      const aStart = toMin(a.startTime);
      const aEnd = toMin(a.endTime);
      const bStart = toMin(b.startTime);
      const bEnd = toMin(b.endTime);
      if (aStart < aEnd && bStart < bEnd && aStart < bEnd && bStart < aEnd) {
        conflicts.push(`${a.name} overlaps ${b.name} (${a.priority >= b.priority ? a.name : b.name} takes priority)`);
      }
    }
  }
  return conflicts;
}

export function filterFamilyDevices(
  devices: FamilyDevice[],
  members: FamilyMember[],
  opts: {
    query: string;
    status: string;
    role: string;
    enrollment: string;
  },
): FamilyDevice[] {
  const q = opts.query.trim().toLowerCase();
  const memberById = new Map(members.map((m) => [m.id, m]));
  return devices.filter((d) => {
    const m = memberById.get(d.memberId);
    if (!m || m.archivedAt) return false;
    if (opts.status !== "all" && d.connectionStatus !== opts.status) return false;
    if (opts.role !== "all" && m.role !== opts.role) return false;
    if (opts.enrollment !== "all" && d.enrollmentStatus !== opts.enrollment) return false;
    if (!q) return true;
    return [d.deviceName, d.manufacturer, d.model, m.displayName, d.maskedIdentifier]
      .join(" ")
      .toLowerCase()
      .includes(q);
  });
}

export function buildReleaseReference(deviceId: string): string {
  const tail = deviceId.replace(/[^a-zA-Z0-9]/g, "").slice(-6).toUpperCase().padStart(6, "0");
  return `FG-REL-${tail}`;
}

export function prioritizeCommandQueue(existing: DeviceCommand[], next: DeviceCommand): DeviceCommand[] {
  const isPriority = next.commandType === "restore_normal_access" || next.commandType === "release_device";
  const cleaned = existing.map((cmd) => {
    if (
      isPriority &&
      cmd.deviceId === next.deviceId &&
      (cmd.state === "requested" || cmd.state === "pending") &&
      cmd.commandType !== "restore_normal_access" &&
      cmd.commandType !== "release_device"
    ) {
      return { ...cmd, state: "cancelled" as CommandState, completedAt: new Date().toISOString() };
    }
    return cmd;
  });
  return [next, ...cleaned];
}

export function buildExportPayload(store: FamilyGuardStore): string {
  const famId = store.activeFamilyId;
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      app: "Family Guard",
      family: store.families.find((f) => f.id === famId),
      members: store.members.filter((m) => m.familyId === famId),
      devices: store.devices.filter((d) => d.familyId === famId),
      policies: Object.values(store.policies).filter((p) =>
        store.devices.some((d) => d.id === p.deviceId && d.familyId === famId),
      ),
      schedules: store.schedules.filter((s) => s.familyId === famId),
      webRules: store.webRules.filter((r) => r.familyId === famId),
      safeZones: store.safeZones.filter((z) => z.familyId === famId),
      releaseRecords: store.releaseRecords.filter((r) => r.familyId === famId),
      auditLogs: store.auditLogs.filter((a) => a.familyId === famId),
    },
    null,
    2,
  );
}

export function triggerJsonDownload(filename: string, content: string): void {
  const blob = new Blob([content], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
