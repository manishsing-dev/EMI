import { Router } from "express";
import { Agreement, AuditLog, Payment } from "../models/finance.js";
import { requireAuth, requireCompanyScope, type AuthedRequest } from "../middleware/auth.js";

export const financeRouter = Router();

financeRouter.get("/companies/:companyId/agreements", requireAuth, requireCompanyScope, async (req, res, next) => {
  try {
    const agreements = await Agreement.find({ companyId: req.params.companyId }).sort({ createdAt: -1 }).limit(100).lean();
    res.json({ agreements });
  } catch (err) {
    next(err);
  }
});

financeRouter.post("/companies/:companyId/agreements", requireAuth, requireCompanyScope, async (req: AuthedRequest<{ companyId: string }>, res, next) => {
  try {
    const principalPaise = Number(req.body?.principalPaise ?? 0);
    const downPaymentPaise = Number(req.body?.downPaymentPaise ?? 0);
    const tenureMonths = Number(req.body?.tenureMonths ?? 1);
    const balancePaise = Math.max(0, principalPaise - downPaymentPaise);
    const agreement = await Agreement.create({
      companyId: req.params.companyId,
      deviceId: req.body?.deviceId,
      employeeId: req.body?.employeeId ?? null,
      principalPaise,
      downPaymentPaise,
      tenureMonths,
      balancePaise,
      status: balancePaise === 0 ? "completed" : "active",
    });
    await AuditLog.create({
      companyId: req.params.companyId,
      actorId: req.auth!.userId,
      action: "agreement.created",
      targetType: "agreement",
      targetId: String(agreement._id),
    });
    res.status(201).json({ agreement });
  } catch (err) {
    next(err);
  }
});

financeRouter.post("/companies/:companyId/agreements/:id/payments", requireAuth, requireCompanyScope, async (req: AuthedRequest<{ companyId: string; id: string }>, res, next) => {
  try {
    const amountPaise = Number(req.body?.amountPaise ?? 0);
    if (!Number.isFinite(amountPaise) || amountPaise <= 0) {
      res.status(400).json({ error: "amountPaise must be > 0" });
      return;
    }
    const agreement = await Agreement.findOne({ _id: req.params.id, companyId: req.params.companyId });
    if (!agreement) {
      res.status(404).json({ error: "Agreement not found" });
      return;
    }
    const payment = await Payment.create({
      companyId: req.params.companyId,
      agreementId: agreement._id,
      amountPaise,
      method: req.body?.method ?? "cash",
      reference: String(req.body?.reference ?? ""),
      recordedBy: req.auth!.userId,
    });
    agreement.balancePaise = Math.max(0, agreement.balancePaise - amountPaise);
    if (agreement.balancePaise === 0) agreement.status = "completed";
    await agreement.save();
    await AuditLog.create({
      companyId: req.params.companyId,
      actorId: req.auth!.userId,
      action: "payment.recorded",
      targetType: "agreement",
      targetId: String(agreement._id),
      metadata: { amountPaise },
    });
    res.status(201).json({ payment, balancePaise: agreement.balancePaise, status: agreement.status });
  } catch (err) {
    next(err);
  }
});

financeRouter.get("/companies/:companyId/audit-logs", requireAuth, requireCompanyScope, async (req, res, next) => {
  try {
    const logs = await AuditLog.find({ companyId: req.params.companyId }).sort({ recordedAt: -1 }).limit(100).lean();
    res.json({ logs });
  } catch (err) {
    next(err);
  }
});
