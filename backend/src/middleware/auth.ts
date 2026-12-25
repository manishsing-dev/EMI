import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

export interface AuthPayload {
  userId: string;
  email: string;
  role: string;
  companyId?: string | null;
  isPlatformAdmin: boolean;
}

export interface AuthedRequest<Params = Request["params"]> extends Request<Params> {
  auth?: AuthPayload;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  try {
    const token = header.slice(7);
    const decoded = jwt.verify(token, env.jwtSecret || "dev-only-secret") as AuthPayload;
    req.auth = decoded;
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired token" });
  }
}

export function requirePlatformAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.auth?.isPlatformAdmin) {
    res.status(403).json({ error: "Platform Super Admin access required" });
    return;
  }
  next();
}

export function requireCompanyScope(req: AuthedRequest, res: Response, next: NextFunction): void {
  const targetCompanyId = req.params.companyId;
  if (!req.auth) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  if (req.auth.isPlatformAdmin || req.auth.companyId === targetCompanyId) {
    next();
    return;
  }
  res.status(403).json({ error: "Cross-company access denied" });
}
