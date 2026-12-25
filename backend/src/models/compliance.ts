import mongoose, { Schema, type Types } from "mongoose";

export interface IDeviceHealth {
  companyId: Types.ObjectId;
  deviceId: Types.ObjectId;
  manufacturer?: string;
  model?: string;
  androidVersion?: string;
  securityPatch?: string;
  batteryPct?: number | null;
  charging?: boolean;
  storageTotalMb?: number | null;
  storageAvailableMb?: number | null;
  screenLockCompliant?: boolean;
  encryptionCompliant?: boolean;
  appVersion?: string;
  recordedAt: Date;
}

const deviceHealthSchema = new Schema<IDeviceHealth>({
  companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true, index: true },
  deviceId: { type: Schema.Types.ObjectId, ref: "Device", required: true, index: true },
  manufacturer: { type: String, default: "" },
  model: { type: String, default: "" },
  androidVersion: { type: String, default: "" },
  securityPatch: { type: String, default: "" },
  batteryPct: { type: Number, default: null },
  charging: { type: Boolean, default: false },
  storageTotalMb: { type: Number, default: null },
  storageAvailableMb: { type: Number, default: null },
  screenLockCompliant: { type: Boolean, default: false },
  encryptionCompliant: { type: Boolean, default: false },
  appVersion: { type: String, default: "" },
  recordedAt: { type: Date, default: Date.now, index: true },
});
export const DeviceHealth = mongoose.model<IDeviceHealth>("DeviceHealth", deviceHealthSchema);

export interface IDisclosure {
  companyId: Types.ObjectId;
  version: number;
  title: string;
  body: string;
  publishedBy: Types.ObjectId;
  publishedAt: Date;
}

const disclosureSchema = new Schema<IDisclosure>({
  companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true, index: true },
  version: { type: Number, required: true },
  title: { type: String, required: true, trim: true },
  body: { type: String, required: true, trim: true },
  publishedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  publishedAt: { type: Date, default: Date.now },
});
disclosureSchema.index({ companyId: 1, version: 1 }, { unique: true });
export const Disclosure = mongoose.model<IDisclosure>("Disclosure", disclosureSchema);

export interface ISupportCase {
  companyId: Types.ObjectId;
  subject: string;
  body: string;
  status: "open" | "resolved";
  createdBy: Types.ObjectId;
}

const supportCaseSchema = new Schema<ISupportCase>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    subject: { type: String, required: true, trim: true },
    body: { type: String, required: true, trim: true },
    status: { type: String, enum: ["open", "resolved"], default: "open" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);
export const SupportCase = mongoose.model<ISupportCase>("SupportCase", supportCaseSchema);
