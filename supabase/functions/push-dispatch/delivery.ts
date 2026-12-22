export type Claim = { id: string; claim: string; token: string };
export async function deliver(
  job: Claim,
  project: string,
  access: string,
  send: typeof fetch = fetch,
) {
  if (!/^[a-z][a-z0-9-]{4,29}$/.test(project) || !access) return "CONFIG";
  try {
    const response = await send(
      "https://fcm.googleapis.com/v1/projects/" + project + "/messages:send",
      {
        method: "POST",
        signal: AbortSignal.timeout(10000),
        headers: {
          authorization: "Bearer " + access,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: {
            token: job.token,
            data: { wake: "sync", delivery: job.id },
            android: { ttl: "300s", priority: "NORMAL" },
          },
        }),
      },
    );
    if (response.status === 429 || response.status >= 500) return "RETRY";
    if (response.status === 401 || response.status === 403) return "CONFIG";
    const body = await response.json();
    if (response.ok && typeof body.name === "string") return "ACCEPTED";
    if (
      body.error?.details?.some(
        (d: { errorCode?: string }) => d.errorCode === "UNREGISTERED",
      )
    )
      return "UNREGISTERED";
    return "REJECTED";
  } catch {
    return "RETRY";
  }
}
