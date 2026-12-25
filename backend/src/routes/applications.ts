import { Router } from "express";
import { Company, User } from "../models/index.js";
import { requireAuth, requirePlatformAdmin, type AuthedRequest } from "../middleware/auth.js";

export const applicationsRouter = Router();

applicationsRouter.post("/applications", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const name = String(req.body?.displayName ?? req.body?.name ?? "").trim();
    const legalName = String(req.body?.legalName ?? name).trim();
    if (!name) {
      res.status(400).json({ error: "Company name is required" });
      return;
    }
    const company = await Company.create({
      name,
      legalName,
      managementMode: "corporate_mdm",
      state: "pending",
      supportPhone: String(req.body?.supportPhone ?? "").trim(),
      address: String(req.body?.address ?? "").trim(),
    });
    res.status(201).json({ application: company });
  } catch (err) {
    next(err);
  }
});

applicationsRouter.get("/applications", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const filter = req.auth?.isPlatformAdmin ? {} : { _id: req.auth?.companyId };
    const applications = await Company.find(filter).sort({ createdAt: -1 }).limit(50).lean();
    res.json({ applications });
  } catch (err) {
    next(err);
  }
});

applicationsRouter.patch("/applications/:id/review", requireAuth, requirePlatformAdmin, async (req, res, next) => {
  try {
    const decision = String(req.body?.state ?? "");
    const ownerUserId = req.body?.ownerUserId ? String(req.body.ownerUserId) : null;
    if (!["active", "suspended"].includes(decision)) {
      res.status(400).json({ error: "State must be active or suspended" });
      return;
    }
    const company = await Company.findByIdAndUpdate(req.params.id, { state: decision }, { new: true }).lean();
    if (!company) {
      res.status(404).json({ error: "Application not found" });
      return;
    }
    if (decision === "active" && ownerUserId) {
      await User.findByIdAndUpdate(ownerUserId, { companyId: company._id, role: "owner" });
    }
    res.json({ company });
  } catch (err) {
    next(err);
  }
});
