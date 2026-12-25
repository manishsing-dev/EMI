import mongoose, { Schema, type Types } from "mongoose";

export interface ICompany {
  name: string;
  legalName: string;
  managementMode: "corporate_mdm" | "emi";
  state: "pending" | "active" | "suspended";
  supportPhone?: string;
  address?: string;
  returnMessage?: string;
  logoUrl?: string;
  apkDownloadUrl?: string;
  apkSha256?: string;
  createdAt: Date;
}

const companySchema = new Schema<ICompany>(
  {
    name: { type: String, required: true, trim: true },
    legalName: { type: String, required: true, trim: true },
    managementMode: { type: String, enum: ["corporate_mdm", "emi"], default: "corporate_mdm" },
    state: { type: String, enum: ["pending", "active", "suspended"], default: "pending" },
    supportPhone: { type: String, default: "" },
    address: { type: String, default: "" },
    returnMessage: { type: String, default: "If found, please return to the company IT department." },
    logoUrl: { type: String, default: "" },
    apkDownloadUrl: { type: String, default: "" },
    apkSha256: { type: String, default: "" },
  },
  { timestamps: true },
);
export const Company = mongoose.model<ICompany>("Company", companySchema);

export interface IUser {
  email: string;
  passwordHash: string;
  isPlatformAdmin: boolean;
  companyId?: Types.ObjectId | null;
  role: "platform_admin" | "owner" | "cashier" | "viewer";
  mfaEnabled: boolean;
}

const userSchema = new Schema<IUser>(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    isPlatformAdmin: { type: Boolean, default: false },
    companyId: { type: Schema.Types.ObjectId, ref: "Company", default: null, index: true },
    role: { type: String, enum: ["platform_admin", "owner", "cashier", "viewer"], default: "viewer" },
    mfaEnabled: { type: Boolean, default: false },
  },
  { timestamps: true },
);
export const User = mongoose.model<IUser>("User", userSchema);

export interface ILicenseAllocation {
  companyId: Types.ObjectId;
  seats: number;
  term: "monthly" | "annual" | "custom";
  expiresAt: Date;
  reason: string;
  allocatedBy: Types.ObjectId;
}

const licenseAllocationSchema = new Schema<ILicenseAllocation>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    seats: { type: Number, required: true, min: 1 },
    term: { type: String, enum: ["monthly", "annual", "custom"], default: "custom" },
    expiresAt: { type: Date, required: true, index: true },
    reason: { type: String, required: true, trim: true },
    allocatedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);
export const LicenseAllocation = mongoose.model<ILicenseAllocation>("LicenseAllocation", licenseAllocationSchema);

export interface IEmployee {
  companyId: Types.ObjectId;
  employeeCode: string;
  name: string;
  department?: string;
  phone?: string;
  active: boolean;
}

const employeeSchema = new Schema<IEmployee>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    employeeCode: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    department: { type: String, default: "" },
    phone: { type: String, default: "" },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
employeeSchema.index({ companyId: 1, employeeCode: 1 }, { unique: true });
export const Employee = mongoose.model<IEmployee>("Employee", employeeSchema);

export interface IDevice {
  companyId: Types.ObjectId;
  employeeId?: Types.ObjectId | null;
  assetTag: string;
  model: string;
  imei1?: string;
  imei2?: string;
  serialTail?: string;
  status: "inventory" | "assigned" | "enrolled" | "locked" | "released";
  lastHeartbeatAt?: Date | null;
  lastBatteryPct?: number | null;
  lastLocation?: { lat: number; lng: number; accuracyM?: number; recordedAt: Date } | null;
}

const deviceSchema = new Schema<IDevice>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    employeeId: { type: Schema.Types.ObjectId, ref: "Employee", default: null },
    assetTag: { type: String, required: true, trim: true },
    model: { type: String, required: true, trim: true },
    imei1: { type: String, default: "" },
    imei2: { type: String, default: "" },
    serialTail: { type: String, default: "" },
    status: { type: String, enum: ["inventory", "assigned", "enrolled", "locked", "released"], default: "inventory" },
    lastHeartbeatAt: { type: Date, default: null },
    lastBatteryPct: { type: Number, default: null },
    lastLocation: {
      type: {
        lat: Number,
        lng: Number,
        accuracyM: Number,
        recordedAt: Date,
      },
      default: null,
    },
  },
  { timestamps: true },
);
deviceSchema.index({ companyId: 1, assetTag: 1 }, { unique: true });
export const Device = mongoose.model<IDevice>("Device", deviceSchema);

export const deviceCommandActions = ["partial_lock", "full_lock", "unlock", "release", "ring", "stop_ring", "locate"] as const;

export interface IDeviceCommand {
  companyId: Types.ObjectId;
  deviceId: Types.ObjectId;
  action: typeof deviceCommandActions[number];
  status: "pending" | "acked" | "failed" | "cancelled";
  reason: string;
  issuedBy: Types.ObjectId;
  ackedAt?: Date | null;
}

const deviceCommandSchema = new Schema<IDeviceCommand>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    deviceId: { type: Schema.Types.ObjectId, ref: "Device", required: true, index: true },
    action: { type: String, enum: deviceCommandActions, required: true },
    status: { type: String, enum: ["pending", "acked", "failed", "cancelled"], default: "pending" },
    reason: { type: String, required: true, trim: true },
    issuedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    ackedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
export const DeviceCommand = mongoose.model<IDeviceCommand>("DeviceCommand", deviceCommandSchema);

export interface IRecoveryIncident {
  companyId: Types.ObjectId;
  deviceId: Types.ObjectId;
  incidentType: "lost" | "stolen";
  status: "open" | "recovered";
  reason: string;
  reportedBy: Types.ObjectId;
  resolvedAt?: Date | null;
}

const recoveryIncidentSchema = new Schema<IRecoveryIncident>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    deviceId: { type: Schema.Types.ObjectId, ref: "Device", required: true, index: true },
    incidentType: { type: String, enum: ["lost", "stolen"], required: true },
    status: { type: String, enum: ["open", "recovered"], default: "open" },
    reason: { type: String, required: true, trim: true },
    reportedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
export const RecoveryIncident = mongoose.model<IRecoveryIncident>("RecoveryIncident", recoveryIncidentSchema);
