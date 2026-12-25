import { Router } from "express";
import { Device, DeviceCommand } from "../models/index.js";
import { requireAuth, requireCompanyScope, type AuthedRequest } from "../middleware/auth.js";
import { signRestoreCode } from "../services/recovery.js";

export const deviceRouter = Router();

deviceRouter.post("/device/heartbeat", async (req, res, next) => {
  try {
    const deviceId = String(req.body?.deviceId ?? "");
    const batteryPct = typeof req.body?.batteryPct === "number" ? req.body.batteryPct : null;
    const status = req.body?.status as string | undefined;
    const location = req.body?.location;
    const update: Record<string, unknown> = { lastHeartbeatAt: new Date() };
    if (batteryPct !== null) update.lastBatteryPct = batteryPct;
    if (status && ["inventory", "assigned", "enrolled", "locked", "released"].includes(status)) {
      update.status = status;
    }
    if (location && typeof location.lat === "number" && typeof location.lng === "number") {
      update.lastLocation = {
        lat: location.lat,
        lng: location.lng,
        accuracyM: typeof location.accuracyM === "number" ? location.accuracyM : undefined,
        recordedAt: new Date(),
      };
    }
    const device = await Device.findByIdAndUpdate(deviceId, update, { new: true }).lean();
    if (!device) {
      res.status(404).json({ error: "Device not found" });
      return;
    }
    res.json({ ok: true, deviceId: device._id, status: device.status });
  } catch (err) {
    next(err);
  }
});

deviceRouter.get("/device/commands", async (req, res, next) => {
  try {
    const deviceId = String(req.query.deviceId ?? "");
    const commands = await DeviceCommand.find({ deviceId, status: "pending" })
      .sort({ createdAt: 1 })
      .limit(20)
      .lean();
    res.json({ commands });
  } catch (err) {
    next(err);
  }
});

deviceRouter.post("/device/commands/:commandId/ack", async (req, res, next) => {
  try {
    const outcome = req.body?.outcome === "failed" ? "failed" : "acked";
    const command = await DeviceCommand.findByIdAndUpdate(
      req.params.commandId,
      { status: outcome, ackedAt: new Date() },
      { new: true },
    ).lean();
    if (!command) {
      res.status(404).json({ error: "Command not found" });
      return;
    }
    res.json({ ok: true, command });
  } catch (err) {
    next(err);
  }
});

deviceRouter.post("/companies/:companyId/devices/:deviceId/restore-code", requireAuth, requireCompanyScope, async (req: AuthedRequest, res) => {
  const privateKeyPem = process.env.RESTORE_SIGNING_PRIVATE_KEY_PEM ?? "";
  if (!privateKeyPem) {
    res.status(503).json({ error: "RESTORE_SIGNING_PRIVATE_KEY_PEM is not configured on the server" });
    return;
  }
  const expiresAtIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const code = signRestoreCode(privateKeyPem, {
    companyId: String(req.params.companyId),
    deviceId: String(req.params.deviceId),
    expiresAtIso,
  });
  res.json({ code, expiresAt: expiresAtIso });
});
