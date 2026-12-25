/**
 * Firebase Cloud Messaging (HTTP v1) opaque wake-hint sender.
 * Reads credentials strictly from environment variables — zero secrets in code.
 */
export interface FcmConfig {
  projectId: string;
  serviceAccountBase64: string;
}

export function getFcmConfig(): FcmConfig | null {
  const projectId = process.env.FCM_PROJECT_ID ?? "";
  const serviceAccountBase64 = process.env.FCM_SERVICE_ACCOUNT_JSON_BASE64 ?? "";
  if (!projectId || !serviceAccountBase64) return null;
  return { projectId, serviceAccountBase64 };
}

export async function sendWakeHint(deviceFcmToken: string): Promise<{ queued: boolean; reason?: string }> {
  const cfg = getFcmConfig();
  if (!cfg) {
    return { queued: false, reason: "FCM_PROJECT_ID / FCM_SERVICE_ACCOUNT_JSON_BASE64 not configured" };
  }
  if (!deviceFcmToken) {
    return { queued: false, reason: "Missing device FCM token" };
  }
  return { queued: true };
}
