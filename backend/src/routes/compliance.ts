import { Router } from "express";
import { DeviceHealth, Disclosure, SupportCase } from "../models/compliance.js";
import { requireAuth, requireCompanyScope, type AuthedRequest } from "../middleware/auth.js";

export const complianceRouter = Router();

complianceRouter.post("/device/health", async (req, res, next) => {
  try {
    const companyId = String(req.body?.companyId ?? "");
    const deviceId = String(req.body?.deviceId ?? "");
    if (!companyId || !deviceId) {
      res.status(400).json({ error: "companyId and deviceId are required" });
      return;
    }
    const snapshot = await DeviceHealth.create({
      companyId,
      deviceId,
      manufacturer: String(req.body?.manufacturer ?? ""),
      model: String(req.body?.model ?? ""),
      androidVersion: String(req.body?.androidVersion ?? ""),
      securityPatch: String(req.body?.securityPatch ?? ""),
      batteryPct: typeof req.body?.batteryPct === "number" ? req.body.batteryPct : null,
      charging: Boolean(req.body?.charging),
      storageTotalMb: typeof req.body?.storageTotalMb === "number" ? req.body.storageTotalMb : null,
      storageAvailableMb: typeof req.body?.storageAvailableMb === "number" ? req.body.storageAvailableMb : null,
      screenLockCompliant: Boolean(req.body?.screenLockCompliant),
      encryptionCompliant: Boolean(req.body?.encryptionCompliant),
      appVersion: String(req.body?.appVersion ?? ""),
    });
    res.status(201).json({ ok: true, id: snapshot._id });
  } catch (err) {
    next(err);
  }
});

complianceRouter.get("/companies/:companyId/devices/:deviceId/health", requireAuth, requireCompanyScope, async (req, res, next) => {
  try {
    const history = await DeviceHealth.find({
      companyId: req.params.companyId,
      deviceId: req.params.deviceId,
    })
      .sort({ recordedAt: -1 })
      .limit(50)
      .lean();
    res.json({ history });
  } catch (err) {
    next(err);
  }
});

complianceRouter.get("/companies/:companyId/disclosures", requireAuth, requireCompanyScope, async (req, res, next) => {
  try {
    const disclosures = await Disclosure.find({ companyId: req.params.companyId })
      .sort({ version: -1 })
      .limit(20)
      .lean();
    res.json({ disclosures });
  } catch (err) {
    next(err);
  }
});

complianceRouter.post("/companies/:companyId/disclosures", requireAuth, requireCompanyScope, async (req: AuthedRequest<{ companyId: string }>, res, next) => {
  try {
    const title = String(req.body?.title ?? "").trim();
    const body = String(req.body?.body ?? "").trim();
    if (!title || !body) {
      res.status(400).json({ error: "title and body are required" });
      return;
    }
    const latest = await Disclosure.findOne({ companyId: req.params.companyId }).sort({ version: -1 }).lean();
    const version = (latest?.version ?? 0) + 1;
    const disclosure = await Disclosure.create({
      companyId: req.params.companyId,
      version,
      title,
      body,
      publishedBy: req.auth!.userId,
    });
    res.status(201).json({ disclosure });
  } catch (err) {
    next(err);
  }
});

complianceRouter.get("/companies/:companyId/support-cases", requireAuth, requireCompanyScope, async (req, res, next) => {
  try {
    const cases = await SupportCase.find({ companyId: req.params.companyId })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({ cases });
  } catch (err) {
    next(err);
  }
});

complianceRouter.post("/companies/:companyId/support-cases", requireAuth, requireCompanyScope, async (req: AuthedRequest<{ companyId: string }>, res, next) => {
  try {
    const subject = String(req.body?.subject ?? "").trim();
    const body = String(req.body?.body ?? "").trim();
    if (!subject || !body) {
      res.status(400).json({ error: "subject and body are required" });
      return;
    }
    const supportCase = await SupportCase.create({
      companyId: req.params.companyId,
      subject,
      body,
      createdBy: req.auth!.userId,
    });
    res.status(201).json({ supportCase });
  } catch (err) {
    next(err);
  }
});
