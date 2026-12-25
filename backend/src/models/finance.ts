import mongoose, { Schema, type Types } from "mongoose";

export interface IAgreement {
  companyId: Types.ObjectId;
  employeeId?: Types.ObjectId | null;
  deviceId: Types.ObjectId;
  principalPaise: number;
  downPaymentPaise: number;
  tenureMonths: number;
  balancePaise: number;
  status: "active" | "completed" | "voided" | "released";
}

const agreementSchema = new Schema<IAgreement>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    employeeId: { type: Schema.Types.ObjectId, ref: "Employee", default: null },
    deviceId: { type: Schema.Types.ObjectId, ref: "Device", required: true, index: true },
    principalPaise: { type: Number, required: true, min: 0 },
    downPaymentPaise: { type: Number, default: 0, min: 0 },
    tenureMonths: { type: Number, required: true, min: 1 },
    balancePaise: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ["active", "completed", "voided", "released"], default: "active" },
  },
  { timestamps: true },
);
export const Agreement = mongoose.model<IAgreement>("Agreement", agreementSchema);

export interface IPayment {
  companyId: Types.ObjectId;
  agreementId: Types.ObjectId;
  amountPaise: number;
  method: "cash" | "upi" | "bank" | "adjustment";
  reference?: string;
  recordedBy: Types.ObjectId;
  recordedAt: Date;
}

const paymentSchema = new Schema<IPayment>({
  companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true, index: true },
  agreementId: { type: Schema.Types.ObjectId, ref: "Agreement", required: true, index: true },
  amountPaise: { type: Number, required: true, min: 1 },
  method: { type: String, enum: ["cash", "upi", "bank", "adjustment"], default: "cash" },
  reference: { type: String, default: "" },
  recordedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  recordedAt: { type: Date, default: Date.now },
});
export const Payment = mongoose.model<IPayment>("Payment", paymentSchema);

export interface IAuditLog {
  companyId?: Types.ObjectId | null;
  actorId?: Types.ObjectId | null;
  action: string;
  targetType: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
  recordedAt: Date;
}

const auditLogSchema = new Schema<IAuditLog>({
  companyId: { type: Schema.Types.ObjectId, ref: "Company", default: null, index: true },
  actorId: { type: Schema.Types.ObjectId, ref: "User", default: null },
  action: { type: String, required: true },
  targetType: { type: String, required: true },
  targetId: { type: String, default: "" },
  metadata: { type: Schema.Types.Mixed, default: {} },
  recordedAt: { type: Date, default: Date.now, index: true },
});
export const AuditLog = mongoose.model<IAuditLog>("AuditLog", auditLogSchema);
