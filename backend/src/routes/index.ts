import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import {
  Company,
  Device,
  DeviceCommand,
  deviceCommandActions,
  Employee,
  LicenseAllocation,
  RecoveryIncident,
  User,
} from "../models/index.js";
import {
  requireAuth,
  requireCompanyScope,
  requirePlatformAdmin,
  type AuthedRequest,
} from "../middleware/auth.js";

export const apiRouter = Router();

apiRouter.get("/health", (_req, res) => {
  res.json({ ok: true, service: "safety-guard-backend" });
});

apiRouter.post("/auth/signup", async (req, res, next) => {
  try {
    const email = String(req.body?.email ?? "").trim().toLowerCase();
    const password = String(req.body?.password ?? "");
    if (!email || password.length < 8) {
      res.status(400).json({ error: "Valid email and password (8+ chars) required" });
      return;
    }
    const existing = await User.findOne({ email }).lean();
    if (existing) {
      res.status(409).json({ error: "Account already exists" });
      return;
    }
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({ email, passwordHash, role: "viewer", isPlatformAdmin: false });
    res.status(201).json({ id: user._id, email: user.email });
  } catch (err) {
    next(err);
  }
});

apiRouter.post("/auth/login", async (req, res, next) => {
  try {
    const email = String(req.body?.email ?? "").trim().toLowerCase();
    const password = String(req.body?.password ?? "");
    const user = await User.findOne({ email });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      res.status(401).json({ error: "Invalid email or password" });
      return;
    }
    const token = jwt.sign(
      {
        userId: String(user._id),
        email: user.email,
        role: user.role,
        companyId: user.companyId ? String(user.companyId) : null,
        isPlatformAdmin: user.isPlatformAdmin,
      },
      env.jwtSecret || "dev-only-secret",
      { expiresIn: "12h" },
    );
    res.json({
      token,
      user: {
        id: user._id,
        email: user.email,
        role: user.role,
        companyId: user.companyId,
        isPlatformAdmin: user.isPlatformAdmin,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Platform Super Admin routes
apiRouter.get("/platform/overview", requireAuth, requirePlatformAdmin, async (_req, res, next) => {
  try {
    const [registeredCompanies, activeCompanies, suspendedCompanies, pendingCompanies, seatsAgg, enrolledDevices] =
      await Promise.all([
        Company.countDocuments(),
        Company.countDocuments({ state: "active" }),
        Company.countDocuments({ state: "suspended" }),
        Company.countDocuments({ state: "pending" }),
        LicenseAllocation.aggregate([
          { $match: { expiresAt: { $gt: new Date() } } },
          { $group: { _id: null, total: { $sum: "$seats" } } },
        ]),
        Device.countDocuments({ status: { $in: ["enrolled", "locked"] } }),
      ]);
    res.json({
      registeredCompanies,
      activeCompanies,
      suspendedCompanies,
      pendingCompanies,
      allocatedSeats: seatsAgg[0]?.total ?? 0,
      enrolledDevices,
    });
  } catch (err) {
    next(err);
  }
});

apiRouter.get("/platform/companies", requireAuth, requirePlatformAdmin, async (_req, res, next) => {
  try {
    const companies = await Company.find().sort({ createdAt: -1 }).limit(50).lean();
    res.json({ companies });
  } catch (err) {
    next(err);
  }
});

apiRouter.patch("/platform/companies/:id/state", requireAuth, requirePlatformAdmin, async (req, res, next) => {
  try {
    const state = String(req.body?.state ?? "");
    if (!["active", "suspended"].includes(state)) {
      res.status(400).json({ error: "State must be active or suspended" });
      return;
    }
    const company = await Company.findByIdAndUpdate(req.params.id, { state }, { new: true }).lean();
    if (!company) {
      res.status(404).json({ error: "Company not found" });
      return;
    }
    res.json({ company });
  } catch (err) {
    next(err);
  }
});

apiRouter.post("/platform/companies/:id/licenses", requireAuth, requirePlatformAdmin, async (req: AuthedRequest<{ id: string }>, res, next) => {
  try {
    const seats = Number(req.body?.seats ?? 0);
    const days = Number(req.body?.days ?? 365);
    const reason = String(req.body?.reason ?? "Platform allocation").trim();
    if (!Number.isFinite(seats) || seats < 1) {
      res.status(400).json({ error: "Seats must be at least 1" });
      return;
    }
    const allocation = await LicenseAllocation.create({
      companyId: req.params.id,
      seats,
      term: days === 30 ? "monthly" : days === 365 ? "annual" : "custom",
      expiresAt: new Date(Date.now() + days * 86_400_000),
      reason,
      allocatedBy: req.auth!.userId,
    });
    res.status(201).json({ allocation });
  } catch (err) {
    next(err);
  }
});

// Tenant-isolated Company routes
apiRouter.get("/companies/:companyId/employees", requireAuth, requireCompanyScope, async (req, res, next) => {
  try {
    const employees = await Employee.find({ companyId: req.params.companyId }).sort({ createdAt: -1 }).limit(100).lean();
    res.json({ employees });
  } catch (err) {
    next(err);
  }
});

apiRouter.post("/companies/:companyId/employees", requireAuth, requireCompanyScope, async (req: AuthedRequest<{ companyId: string }>, res, next) => {
  try {
    const name = String(req.body?.name ?? "").trim();
    const employeeCode = String(req.body?.employeeCode ?? `EMP-${Date.now().toString().slice(-6)}`).trim();
    const department = String(req.body?.department ?? "").trim();
    const phone = String(req.body?.phone ?? "").trim();
    if (!name) {
      res.status(400).json({ error: "Employee name is required" });
      return;
    }
    const employee = await Employee.create({
      companyId: req.params.companyId,
      employeeCode,
      name,
      department,
      phone,
    });
    res.status(201).json({ employee });
  } catch (err) {
    next(err);
  }
});

apiRouter.get("/companies/:companyId/devices", requireAuth, requireCompanyScope, async (req, res, next) => {
  try {
    const devices = await Device.find({ companyId: req.params.companyId }).sort({ createdAt: -1 }).limit(100).lean();
    res.json({ devices });
  } catch (err) {
    next(err);
  }
});

apiRouter.post("/companies/:companyId/devices", requireAuth, requireCompanyScope, async (req: AuthedRequest<{ companyId: string }>, res, next) => {
  try {
    const assetTag = String(req.body?.assetTag ?? `ASSET-${Date.now().toString().slice(-6)}`).trim();
    const model = String(req.body?.model ?? "").trim();
    if (!model) {
      res.status(400).json({ error: "Device model is required" });
      return;
    }
    const device = await Device.create({
      companyId: req.params.companyId,
      assetTag,
      model,
      imei1: String(req.body?.imei1 ?? "").trim(),
      imei2: String(req.body?.imei2 ?? "").trim(),
      serialTail: String(req.body?.serialTail ?? "").trim(),
    });
    res.status(201).json({ device });
  } catch (err) {
    next(err);
  }
});

apiRouter.post("/companies/:companyId/commands", requireAuth, requireCompanyScope, async (req: AuthedRequest<{ companyId: string }>, res, next) => {
  try {
    const deviceId = String(req.body?.deviceId ?? "");
    const action = deviceCommandActions.find((candidate) => candidate === req.body?.action);
    if (!action) {
      res.status(400).json({ error: "Unsupported device command" });
      return;
    }
    const reason = String(req.body?.reason ?? "Admin command").trim();
    const command = await DeviceCommand.create({
      companyId: req.params.companyId,
      deviceId,
      action,
      reason,
      issuedBy: req.auth!.userId,
    });
    res.status(201).json({ command });
  } catch (err) {
    next(err);
  }
});

apiRouter.post("/companies/:companyId/recovery", requireAuth, requireCompanyScope, async (req: AuthedRequest<{ companyId: string }>, res, next) => {
  try {
    const incident = await RecoveryIncident.create({
      companyId: req.params.companyId,
      deviceId: req.body?.deviceId,
      incidentType: req.body?.incidentType === "stolen" ? "stolen" : "lost",
      reason: String(req.body?.reason ?? "Reported from admin console").trim(),
      reportedBy: req.auth!.userId,
    });
    res.status(201).json({ incident });
  } catch (err) {
    next(err);
  }
});
