export type MainSection = "home" | "location" | "controls" | "activity" | "settings";

export type MemberRole = "primary_guardian" | "guardian" | "adult" | "child";
export type AgeGroup = "under_13" | "teen_13_17" | "adult";
export type ManagementModel = "voluntary_companion" | "supervised_child" | "work_profile";

export type EnrollmentStatus =
  | "not_enrolled"
  | "invitation_pending"
  | "awaiting_consent"
  | "awaiting_verification"
  | "enrolled_verified"
  | "enrollment_failed"
  | "release_pending"
  | "released"
  | "unlinked";

export type ConnectionStatus = "online" | "offline" | "stale" | "unknown";

export type CommandState =
  | "requested"
  | "pending"
  | "acknowledged"
  | "applied"
  | "failed"
  | "expired"
  | "cancelled"
  | "unsupported";

export type CapabilitySupport = "supported" | "unavailable" | "pending" | "confirmed";

export type ScheduleType = "school" | "homework" | "bedtime" | "weekend" | "holiday" | "custom";

export interface Family {
  id: string;
  name: string;
  timezone: string;
  locationRetentionDays: number;
  activityRetentionDays: number;
  archivedAt?: string | null;
  createdAt: string;
}

export interface FamilyMember {
  id: string;
  familyId: string;
  displayName: string;
  role: MemberRole;
  ageGroup: AgeGroup;
  contactTail: string;
  photoUrl?: string | null;
  locationSharingEnabled: boolean;
  locationConsentLabel: string;
  locationRevokedAt?: string | null;
  archivedAt?: string | null;
  initials: string;
}

export interface DeviceCapabilities {
  screenTime: CapabilitySupport;
  appLimits: CapabilitySupport;
  webSafety: CapabilitySupport;
  cameraPolicy: CapabilitySupport;
  purchaseApproval: CapabilitySupport;
  locationSharing: CapabilitySupport;
  ringDevice: CapabilitySupport;
  managedApps: CapabilitySupport;
}

export interface FamilyDevice {
  id: string;
  familyId: string;
  memberId: string;
  deviceName: string;
  manufacturer: string;
  model: string;
  androidVersion: string;
  sdkLevel: number;
  maskedIdentifier: string;
  fullIdentifierLast8: string;
  managementModel: ManagementModel;
  enrollmentStatus: EnrollmentStatus;
  connectionStatus: ConnectionStatus;
  batteryPct: number;
  batteryCharging: boolean;
  lastSyncAt: string;
  verifiedAt?: string | null;
  releasedAt?: string | null;
  unlinkedAt?: string | null;
  ringing: boolean;
  supportSessionActive: boolean;
  usedMinutesToday: number;
  capabilities: DeviceCapabilities;
}

export interface AppLimit {
  id: string;
  deviceId: string;
  appName: string;
  category: string;
  dailyLimitMinutes: number;
  usedMinutesToday: number;
  approved: boolean;
  blockedDuringSchool: boolean;
}

export interface DevicePolicy {
  deviceId: string;
  dailyLimitMinutes: number;
  bedtimeEnabled: boolean;
  schoolModeEnabled: boolean;
  studyModeEnabled: boolean;
  focusModeEnabled: boolean;
  installApprovalRequired: boolean;
  purchaseApprovalRequired: boolean;
  safeBrowsingEnabled: boolean;
  cameraAllowed: boolean;
  emergencyCallsAlwaysAllowed: true;
  pausedUntil?: string | null;
  revision: number;
  syncState: CommandState;
  lastConfirmedAt?: string | null;
}

export interface ScheduleProfile {
  id: string;
  familyId: string;
  name: string;
  type: ScheduleType;
  daysLabel: string;
  startTime: string;
  endTime: string;
  priority: number;
  enabled: boolean;
  targetMemberIds: string[];
}

export interface WebSafetyRule {
  id: string;
  familyId: string;
  ruleType: "category_block" | "allow_domain" | "block_domain" | "school_schedule";
  target: string;
  label: string;
  enabled: boolean;
}

export interface SafeZone {
  id: string;
  familyId: string;
  name: string;
  zoneType: "home" | "school" | "activities" | "custom";
  x: number; // map canvas normalized 0..100
  y: number; // map canvas normalized 0..100
  radiusM: number;
  notifyArrival: boolean;
  notifyDeparture: boolean;
  enabled: boolean;
}

export interface LocationSnapshot {
  id: string;
  memberId: string;
  deviceId?: string;
  x: number; // map canvas normalized 0..100
  y: number; // map canvas normalized 0..100
  lat: number;
  lng: number;
  accuracyM: number;
  placeLabel: string;
  zoneName?: string;
  source: "permission_granted" | "manual_check_in" | "sos_share";
  recordedAt: string;
  trail?: Array<{ x: number; y: number; time: string }>;
}

export interface TimeRequest {
  id: string;
  familyId: string;
  memberId: string;
  deviceId: string;
  requestedMinutes: number;
  appLabel: string;
  reason: string;
  status: "pending" | "approved" | "denied" | "expired";
  createdAt: string;
  resolvedAt?: string;
}

export interface TrustedContact {
  id: string;
  familyId: string;
  name: string;
  relationship: string;
  phoneTail: string;
  isPrimary: boolean;
}

export interface SosEvent {
  id: string;
  familyId: string;
  memberId: string;
  deviceId?: string;
  status: "active" | "acknowledged" | "resolved";
  note: string;
  placeLabel: string;
  triggeredAt: string;
  resolvedAt?: string;
}

export interface DeviceCommand {
  id: string;
  familyId: string;
  deviceId: string;
  commandType:
    | "refresh_status"
    | "find_device"
    | "ring"
    | "stop_ring"
    | "sync_policy"
    | "restore_normal_access"
    | "start_support_session"
    | "end_support_session"
    | "release_device";
  label: string;
  state: CommandState;
  reason?: string;
  requestedAt: string;
  acknowledgedAt?: string;
  completedAt?: string;
}

export interface NotificationItem {
  id: string;
  familyId: string;
  category: "safety" | "location" | "requests" | "policies" | "devices" | "sos";
  title: string;
  body: string;
  severity: "info" | "warning" | "critical";
  timestamp: string;
  read: boolean;
  dedupeKey: string;
}

export interface AuditEvent {
  id: string;
  familyId: string;
  actorName: string;
  actorRole: MemberRole | "system";
  eventType: string;
  summary: string;
  timestamp: string;
}

export interface FamilyInvitation {
  id: string;
  familyId: string;
  displayName: string;
  intendedRole: "guardian" | "adult" | "child";
  ageGroup: AgeGroup;
  referenceCode: string;
  pairingUrl: string;
  expiresAt: string;
  status: "issued" | "redeemed" | "expired" | "revoked";
}

export interface NotificationPrefs {
  safeZoneArrival: boolean;
  safeZoneDeparture: boolean;
  lowBattery: boolean;
  deviceOffline: boolean;
  screenTimeLimit: boolean;
  timeRequests: boolean;
  enrollmentEvents: boolean;
  policyChanges: boolean;
  releaseConfirmation: boolean;
  emergencySos: true;
}

export interface PersonalizationSettings {
  theme: "light" | "dark" | "system";
  timeFormat: "12h" | "24h";
  language: "English" | "Hindi" | "Spanish";
  reducedMotion: boolean;
  largeText: boolean;
  childFamilyWallpaper: boolean;
  notifications: NotificationPrefs;
}

export interface ReleaseRecord {
  id: string;
  familyId: string;
  deviceId: string;
  deviceName: string;
  memberName: string;
  reference: string;
  status: "release_pending" | "released";
  releasedAt: string;
  guardianName: string;
  reason: string;
}

export interface FamilyGuardStore {
  version: number;
  activeFamilyId: string;
  families: Family[];
  members: FamilyMember[];
  devices: FamilyDevice[];
  policies: Record<string, DevicePolicy>;
  appLimits: AppLimit[];
  schedules: ScheduleProfile[];
  webRules: WebSafetyRule[];
  safeZones: SafeZone[];
  locations: LocationSnapshot[];
  timeRequests: TimeRequest[];
  trustedContacts: TrustedContact[];
  sosEvents: SosEvent[];
  commands: DeviceCommand[];
  notifications: NotificationItem[];
  auditLogs: AuditEvent[];
  invitations: FamilyInvitation[];
  releaseRecords: ReleaseRecord[];
  personalization: PersonalizationSettings;
}
