import { loadCorporatePermissionReview } from "../../modules/corporate/lib/fleet-permission-review";
import { configuredBackend } from "./backend-config";
import { watchShop } from "./realtime";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  derive,
  type Workspace,
  type Row,
  type Operation,
  type DeviceFinancingRow,
  type DeviceSlaEvent,
  type ComplianceAuditLog,
  type GuarantorRow,
  type CustomerLookupResult,
  type DeviceCheckResult,
  type CompleteNewSaleResult,
  type CompatibilityRow,
  type RegisteredDeviceOverviewRow,
  type QrKind,
} from "../types/model";

// A Vite build has one backend identity and one staff session per browser tab.
// Sharing that client avoids duplicate GoTrue listeners/token refresh and unstable
// React dependencies. The fixed auth storage key must never be reused across a
// changed backend identity within this runtime; require a fresh page instead.
let staffConnection: { origin: string; publicKey: string; client: SupabaseClient } | null = null;

export function connect() {
  if (import.meta.env.MODE === "demo" || typeof window === "undefined") return null;
  const config = configuredBackend();
  if (!config) return null;
  const { origin: url, publicKey: key } = config;
  if (staffConnection) {
    return staffConnection.origin === url && staffConnection.publicKey === key
      ? staffConnection.client
      : null;
  }
  // Persist verified staff session for up to 60h across reloads/tabs (Supabase server settings still apply).
  const storage = {
    getItem: (k: string) => localStorage.getItem(k),
    setItem: (k: string, v: string) => localStorage.setItem(k, v),
    removeItem: (k: string) => localStorage.removeItem(k),
  };
  const client = createClient(url, key, {
    realtime: { reconnectAfterMs: attempt => Math.min(30000, 500 * 2 ** Math.min(6, attempt)) + Math.random() * 400 },
    auth: {
      flowType: "pkce",
      storage,
      storageKey: "emiguard-staff",
      detectSessionInUrl: false,
      autoRefreshToken: true,
      persistSession: true,
    },
  });
  staffConnection = { origin: url, publicKey: key, client };
  return client;
}
export type Membership = {
  shop: string;
  role: Workspace["role"];
  name: string;
  branches: string[];
};
export async function memberships(client: SupabaseClient) {
  const { data, error } = await client
    .from("members")
    .select("shop,role,shops(name,branches)")
    .order("shop");
  if (error) throw error;
  return data.map((row: Row): Membership => ({
    shop: row.shop,
    role: row.role,
    name: row.shops.name,
    branches: row.shops.branches,
  }));
}
const terms = [
  "price",
  "deposit",
  "fee",
  "bps",
  "months",
  "method",
  "first_due",
];
const writes = {
  customer: ["customers", ["name", "phone"]],
  device: ["devices", ["model", "serial", "branch"]],
  sale: ["agreements", ["customer", "device", ...terms, "signer"]],
  reverse: ["entries", ["loan", "amount", "ref", "undo", "reason"]],
  dispute: ["cases", ["loan", "reason"]],
} as const;
const fields = (names: readonly string[], args: unknown[]) =>
  Object.fromEntries(names.map((name, i) => [name, args[i]]));

export function hosted(
  client: SupabaseClient,
  m: Membership,
  user: string,
  signOut: () => void,
  changeShop?: () => void,
): Workspace {
  const shop = m.shop;
  async function execute(op: Operation, args: any[]): Promise<Row[]> {
    if (op === "quote") {
      const { data, error } = await client.rpc("schedule", fields(terms, args));
      if (error) throw error;
      return data.map((x: Row) => ({ ...x, day: x.due }));
    }
    if (op === "resolve") {
      const { data, error } = await client
        .from("cases")
        .update({ resolution: args[0] })
        .eq("shop", shop)
        .eq("id", args[1])
        .select("id")
        .single();
      if (error) throw error;
      return [data!];
    }
    if (args[0] !== shop) throw Error("Shop changed");
    if (op === "payment") {
      const { data, error } = await client.rpc("post_cash", {
        p_shop: shop,
        p_loan: args[1],
        p_amount: args[2],
        p_ref: args[3],
      });
      if (error) throw error;
      return [{ id: data }];
    }
    const [table, keys] = writes[op];
    const { data, error } = await client
      .from(table)
      .insert({ shop, ...fields(keys, args.slice(1)) })
      .select("id")
      .single();
    if (error) throw error;
    return [data!];
  }
  return {
    ...m,
    integrations:m.role==="owner"?{
      async targets(values){
        const {data,error}=await client.rpc("integration_targets",{p_shop:shop,p_firebase:values?.firebase??null,p_merchant:values?.merchant??null});
        if(error||!data)throw Error("Unable to access provider settings. Verify owner MFA and migration 34.");
        return data;
      },
      async check(){
        const {data,error}=await client.functions.invoke("integration-health",{body:{shop},timeout:20000});
        if(error||!data?.auth)throw Error("Health check failed. Verify deployment, shop ID, staff origin and MFA.");
        return data;
      },
      async revoke(){
        const {error}=await client.auth.signOut({scope:"others"});
        if(error)throw Error("Session revocation failed. Sign in again and retry.");
      }
    }:undefined,
    watch: watchShop(client, shop),
    branchAdmin:m.role==="owner"?async(action,args)=>{
      const {data,error}=await client.rpc("branch_admin",{p_shop:shop,p_action:action,p_data:args});
      if(error) throw new Error(error.message);
      return data;
    }:undefined,
    securityIncidentIndex: m.role === "owner" ? async (kind, sale, offset) => {
      const { data, error } = await client.rpc("security_incident_index", {
        p_shop: shop, p_kind: kind || null, p_sale: sale || null, p_offset: offset,
      });
      if (error?.code === "PGRST202") throw new Error("Security incidents are unavailable until the staging database migration is applied.");
      if (error) throw new Error(error.message);
      return data;
    } : undefined,
    securityIncidents: m.role === "owner" ? async (loan, kind, reason) => {
      const { data, error } = await client.rpc("sale_security_incidents", {
        p_shop: shop, p_loan: loan, p_kind: kind ?? null, p_reason: reason ?? null,
      });
      if (error?.code === "PGRST202") throw new Error("Security incidents are unavailable until the staging database migration is applied.");
      if (error) throw new Error(error.message);
      return data;
    } : undefined,
    returns:m.role==="clerk"?undefined:async(action,args)=>{
      const {data,error}=await client.rpc("return_console",{p_shop:shop,p_action:action,p_data:args});
      if(error)throw new Error(error.message);
      return data;
    },
    push: m.role==="owner" ? async loan=>{
      const {data,error}=await client.rpc("push_console",{p_shop:shop,p_request:loan??null});
      if(error) throw new Error(error.message);
      return data;
    }:undefined,
    summary: m.role==="owner" ? async (branch,signal)=>{
      const {data,error}=await client.rpc("operations_summary",{p_shop:shop,p_branch:branch||null}).abortSignal(signal);
      if(error)throw error;
      return data;
    }:undefined,
    user,
    signOut,
    async isSessionRevoked() {
      const { data, error } = await client.auth.getUser();
      if (!error && data.user) return false;
      const status = (error as { status?: number } | null)?.status;
      const code = (error as { code?: string } | null)?.code;
      return status === 401 || code === "session_not_found" || code === "user_not_found" || code === "bad_jwt";
    },
    changeShop,
    execute,
    archive: async (kind,ids,archive,reason) => {
      const {error} = await client.rpc("archive_records", {
        p_shop:shop,p_kind:kind,p_ids:ids,p_archive:archive,p_reason:reason
      });
      if(error) throw new Error(error.message);
    },
    manageBorrowerLink: async (loan, revoke) => {
      const {data,error} = await client.rpc("manage_borrower_link",{p_shop:shop,p_loan:loan,p_revoke:revoke});
      if(error) throw error;
      return data;
    },
    shift: async (args) => {
      const { data, error } = await client.rpc("cash_shift", { ...args, p_shop: shop });
      if (error) throw new Error(error.message);
      return data;
    },
    cashClose: async (args) => {
      const { data, error } = await client.rpc("cash_close", { p_shop: shop, ...args });
      if (error) throw new Error(error.message);
      return data;
    },
    lookupEnrollment: m.role === "owner" ? async (reference) => {
      const { data, error } = await client.rpc("lookup_device_enrollment", {
        p_shop: shop,
        p_reference: reference,
      });
      if (error) throw error;
      return data;
    } : undefined,
    unlinkCustomer:
      m.role === "owner"
        ? async (customer) => {
            const { error } = await client.rpc("unlink_customer", {
              p_shop: shop,
              p_customer: customer,
            });
            if (error) throw error;
          }
        : undefined,
    linkCustomer:
      m.role === "owner"
        ? async (customer, email) => {
            const { error } = await client.rpc("invite_customer", {
              p_shop: shop,
              p_customer: customer,
              p_email: email,
            });
            if (error) throw error;
          }
        : undefined,
    documents: {
      async list(customer) {
        const { data, error } = await client.storage
          .from("kyc-private")
          .list(shop + "/" + customer, {
            limit: 100,
            sortBy: { column: "created_at", order: "desc" },
          });
        if (error) throw error;
        return data.map((file) => file.name);
      },
      async upload(customer, file, docType = "id_proof") {
        const extensions: Record<string, string> = {
          "application/pdf": "pdf",
          "image/png": "png",
          "image/jpeg": "jpg",
        };
        const extension = extensions[file.type];
        if (!extension || file.size === 0 || file.size > 5 * 1024 * 1024)
          throw new Error("Select a PDF, JPG or PNG under 5 MB.");
        const path =
          shop + "/" + customer + "/" + crypto.randomUUID() + "." + extension;
        const buffer = await file.arrayBuffer();
        const digestBytes = await crypto.subtle.digest("SHA-256", buffer);
        const sha256Hex = Array.from(new Uint8Array(digestBytes))
          .map((b) => b.toString(16).padStart(2, "0"))
          .join("");
        const { error } = await client.storage
          .from("kyc-private")
          .upload(path, file, { upsert: false, contentType: file.type });
        if (error) throw error;
        const { error: metaError } = await client.rpc("record_kyc_document", {
          p_shop: shop,
          p_customer: customer,
          p_object_path: path,
          p_doc_type: docType,
          p_mime_type: file.type,
          p_size_bytes: file.size,
          p_sha256_hex: sha256Hex,
        });
        if (metaError) {
          await client.storage.from("kyc-private").remove([path]).catch(() => {});
          throw metaError;
        }
      },
      async download(customer, name) {
        const { data, error } = await client.storage
          .from("kyc-private")
          .download(shop + "/" + customer + "/" + name);
        if (error) throw error;
        return data;
      },
      // Use only an explicitly classified, verified customer portrait. Never surface ID or
      // address proof, pending/rejected material, or a public storage URL in the directory.
      profilePhoto: m.role === "owner" ? async (customer) => {
        const { data, error } = await client
          .from("kyc_documents")
          .select("object_path,mime_type")
          .eq("shop", shop)
          .eq("customer", customer)
          .eq("doc_type", "customer_photo")
          .eq("status", "verified")
          .in("mime_type", ["image/jpeg", "image/png"])
          .order("uploaded_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (error || !data) return null;
        const path = String(data.object_path ?? "");
        const prefix = shop + "/" + customer + "/";
        if (!path.startsWith(prefix) || !/^[a-f0-9-]{36}\.(jpg|png)$/i.test(path.slice(prefix.length))) return null;
        const result = await client.storage.from("kyc-private").download(path);
        const file = result.data;
        if (result.error || !file || !["image/jpeg", "image/png"].includes(file.type) ||
            file.size === 0 || file.size > 5 * 1024 * 1024) return null;
        return file;
      } : undefined,
      async financial(kind, id) {
        const { data, error } = await client
          .from("financial_documents")
          .select("id,kind,issued_at,payload,sha256_hex")
          .eq("shop", shop)
          .eq("kind", kind)
          .eq("source_id", id)
          .maybeSingle();
        if (error) throw error;
        return data;
      },
      async recordKycMeta(customer, path, docType, mimeType, sizeBytes, sha256Hex) {
        const { error } = await client.rpc("record_kyc_document", {
          p_shop: shop,
          p_customer: customer,
          p_object_path: path,
          p_doc_type: docType,
          p_mime_type: mimeType,
          p_size_bytes: sizeBytes,
          p_sha256_hex: sha256Hex,
        });
        if (error) throw error;
      },
      async listKycMeta(customer) {
        const { data, error } = await client
          .from("kyc_documents")
          .select("id,object_path,doc_type,mime_type,size_bytes,sha256_hex,status,uploaded_at,review_note")
          .eq("shop", shop)
          .eq("customer", customer)
          .order("uploaded_at", { ascending: false });
        if (error) throw error;
        return data ?? [];
      },
      async reviewKyc(docId, status, note) {
        const { error } = await client.rpc("review_kyc_document", {
          p_shop: shop,
          p_doc_id: docId,
          p_status: status,
          p_note: note,
        });
        if (error) throw error;
      },
    },
    compliance: {
      async loadShop() {
        const full17 = await client
          .from("shops")
          .select("gro_name,gro_email,gro_phone,upi_vpa,late_fee_bps,apk_download_url,apk_sha256,api_base_url,shop_address,shop_phone,shop_maps_url")
          .eq("id", shop)
          .single();
        if (!full17.error && full17.data) {
          return {
            groName: String(full17.data.gro_name || ""),
            groEmail: String(full17.data.gro_email || ""),
            groPhone: String(full17.data.gro_phone || ""),
            upiVpa: String(full17.data.upi_vpa || ""),
            lateFeeBps: Number(full17.data.late_fee_bps || 0),
            apkDownloadUrl: String(full17.data.apk_download_url || ""),
            apkSha256: String(full17.data.apk_sha256 || ""),
            apiBaseUrl: String(full17.data.api_base_url || ""),
            shopAddress: String(full17.data.shop_address || ""),
            shopPhone: String(full17.data.shop_phone || ""),
            shopMapsUrl: String(full17.data.shop_maps_url || ""),
          };
        }
        const full = await client
          .from("shops")
          .select("gro_name,gro_email,gro_phone,upi_vpa,late_fee_bps,apk_download_url,apk_sha256,api_base_url")
          .eq("id", shop)
          .single();
        if (!full.error && full.data) {
          return {
            groName: String(full.data.gro_name || ""),
            groEmail: String(full.data.gro_email || ""),
            groPhone: String(full.data.gro_phone || ""),
            upiVpa: String(full.data.upi_vpa || ""),
            lateFeeBps: Number(full.data.late_fee_bps || 0),
            apkDownloadUrl: String(full.data.apk_download_url || ""),
            apkSha256: String(full.data.apk_sha256 || ""),
            apiBaseUrl: String(full.data.api_base_url || ""),
            shopAddress: "",
            shopPhone: "",
            shopMapsUrl: "",
          };
        }
        // Backwards-compatible fallback before Migration #16/#17 are applied
        const { data, error } = await client
          .from("shops")
          .select("gro_name,gro_email,gro_phone,upi_vpa,late_fee_bps")
          .eq("id", shop)
          .single();
        if (error) throw error;
        return {
          groName: String(data?.gro_name || ""),
          groEmail: String(data?.gro_email || ""),
          groPhone: String(data?.gro_phone || ""),
          upiVpa: String(data?.upi_vpa || ""),
          lateFeeBps: Number(data?.late_fee_bps || 0),
          apkDownloadUrl: "",
          apkSha256: "",
          apiBaseUrl: "",
          shopAddress: "",
          shopPhone: "",
          shopMapsUrl: "",
        };
      },
      async updateShop(payload) {
        const { error } = await client.rpc("update_shop_compliance", {
          p_shop: shop,
          p_gro_name: payload.groName,
          p_gro_email: payload.groEmail,
          p_gro_phone: payload.groPhone,
          p_upi_vpa: payload.upiVpa,
          p_late_fee_bps: payload.lateFeeBps,
        });
        if (error) throw error;
      },
      async updateProvisioning(payload) {
        const { error } = await client.rpc("update_shop_provisioning", {
          p_shop: shop,
          p_apk_download_url: payload.apkDownloadUrl,
          p_apk_sha256: payload.apkSha256,
          p_api_base_url: payload.apiBaseUrl,
        });
        if (error) throw error;
      },
      async updateSupport(payload) {
        const { error } = await client.rpc("update_shop_support", {
          p_shop: shop,
          p_shop_address: payload.shopAddress,
          p_shop_phone: payload.shopPhone,
          p_shop_maps_url: payload.shopMapsUrl,
        });
        if (error) throw error;
      },
      async registerDevice(payload) {
        const { data, error } = await client.rpc("register_device_inventory", {
          p_shop: shop,
          p_brand: payload.brand,
          p_model: payload.model,
          p_serial: payload.serial,
          p_imei1: payload.imei1,
          p_imei2: payload.imei2,
          p_branch: payload.branch,
          p_purchase_price: payload.purchasePrice,
          p_down_payment: payload.downPayment,
        });
        if (error) throw error;
        return String(data);
      },
      async recordHandover(payload) {
        const { data, error } = await client.rpc("record_device_handover", {
          p_shop: shop,
          p_loan: payload.loan,
          p_box_sealed: payload.boxSealed,
          p_imei_matched: payload.imeiMatched,
          p_kfs_explained: payload.kfsExplained,
          p_dpc_disclosed: payload.dpcDisclosed,
          p_signer_name: payload.signerName,
        });
        if (error) throw error;
        return String(data);
      },
      async recordReturn(device, reason) {
        const { error } = await client.rpc("record_device_return", {
          p_shop: shop,
          p_device: device,
          p_reason: reason,
        });
        if (error) throw error;
      },
      async postPayment(loan, amount, ref, mode) {
        const { data, error } = await client.rpc("post_payment", {
          p_shop: shop,
          p_loan: loan,
          p_amount: amount,
          p_ref: ref,
          p_mode: mode,
        });
        if (error) throw error;
        return String(data);
      },
    },
    staff:
      m.role === "owner"
        ? {
            async list() {
              const { data, error } = await client.rpc("staff_list", {
                p_shop: shop,
              });
              if (error) throw error;
              return data;
            },
            async set(id, role) {
              const { error } = await client.rpc("set_staff", {
                p_shop: shop,
                p_account: id,
                p_role: role,
              });
              if (error) throw error;
            },
          }
        : undefined,
    guarantors:
      m.role === "owner" || m.role === "cashier"
        ? {
            async overview() {
              const { data, error } = await client.rpc("guarantor_overview", {
                p_shop: shop,
              });
              if (error) throw error;
              return (data ?? []) as GuarantorRow[];
            },
            async create(payload) {
              const { data, error } = await client.rpc("create_guarantor", {
                p_shop: shop,
                p_name: payload.name,
                p_phone: payload.phone,
                p_relation: payload.relation,
                p_consent: payload.consent,
              });
              if (error) throw error;
              return String(data);
            },
            async linkLoan(loan, guarantor) {
              const { error } = await client.rpc("link_agreement_guarantor", {
                p_shop: shop,
                p_loan: loan,
                p_guarantor: guarantor,
              });
              if (error) throw error;
            },
            async unlinkLoan(loan) {
              const { error } = await client.rpc("unlink_agreement_guarantor", {
                p_shop: shop,
                p_loan: loan,
              });
              if (error) throw error;
            },
            async invite(guarantor, email) {
              const { error } = await client.rpc("invite_guarantor", {
                p_shop: shop,
                p_guarantor: guarantor,
                p_email: email,
              });
              if (error) throw error;
            },
            async unlinkAccount(guarantor) {
              const { error } = await client.rpc("unlink_guarantor_account", {
                p_shop: shop,
                p_guarantor: guarantor,
              });
              if (error) throw error;
            },
          }
        : undefined,
    sales: {
      lookupCustomer:
        m.role === "owner" || m.role === "cashier"
          ? async (phone) => {
              const { data, error } = await client.rpc("lookup_customer_by_phone", {
                p_shop: shop,
                p_phone: phone,
              });
              if (error) throw error;
              return data as CustomerLookupResult;
            }
          : undefined,
      async checkDevice(payload) {
        const { data, error } = await client.rpc("check_device_identifiers", {
          p_shop: shop,
          p_serial: payload.serial,
          p_imei1: payload.imei1 || null,
          p_imei2: payload.imei2 || null,
        });
        if (error) throw error;
        return data as DeviceCheckResult;
      },
      completeNewSale:
        m.role === "owner"
          ? async (payload) => {
              const { data, error } = await client.rpc("complete_new_sale", {
                p_shop: shop,
                p_customer_id: payload.customerId,
                p_customer_mode: payload.customerMode,
                p_customer_name: payload.customerName,
                p_customer_phone: payload.customerPhone,
                p_customer_email: payload.customerEmail || null,
                p_customer_address: payload.customerAddress || null,
                p_customer_notes: payload.customerNotes || null,
                p_device_source: payload.deviceSource,
                p_device_id: payload.deviceId,
                p_brand: payload.brand || null,
                p_model: payload.model,
                p_serial: payload.serial,
                p_imei1: payload.imei1 || null,
                p_imei2: payload.imei2 || null,
                p_branch: payload.branch,
                p_imei_override_reason: payload.imeiOverrideReason || null,
                p_price: payload.price,
                p_deposit: payload.deposit,
                p_fee: payload.fee,
                p_bps: payload.bps,
                p_months: payload.months,
                p_method: payload.method,
                p_first_due: payload.firstDue,
                p_signer: payload.signer,
                p_enrollment_status: payload.enrollmentStatus,
                p_enrollment_note: payload.enrollmentNote || null,
                p_issue_token: payload.issueToken,
                p_enrollment_reference: payload.enrollmentReference || null,
              });
              if (error) throw error;
              return data as CompleteNewSaleResult;
            }
          : undefined,
      updateEnrollmentStatus:
        m.role === "owner"
          ? async (loan, status, note) => {
              const { error } = await client.rpc(
                "update_agreement_enrollment_status",
                {
                  p_shop: shop,
                  p_loan: loan,
                  p_status: status,
                  p_note: note || null,
                },
              );
              if (error) throw error;
            }
          : undefined,
      voidWrongSale:
        m.role === "owner"
          ? async (loan, reason) => {
              const { error } = await client.rpc("void_wrong_sale", {
                p_shop: shop,
                p_loan: loan,
                p_reason: reason,
              });
              if (error) throw new Error(error.message);
            }
          : undefined,
      cancelAgreement:
        m.role === "owner"
          ? async (loan, reason) => {
              const { data, error } = await client.rpc("cancel_agreement", {
                p_shop: shop,
                p_loan: loan,
                p_reason: reason,
              });
              if (error) throw new Error(error.message);
              return data;
            }
          : undefined,
      archiveAgreement:
        m.role === "owner"
          ? async (loan, archive, reason) => {
              const { data, error } = await client.rpc("archive_agreement", {
                p_shop: shop,
                p_loan: loan,
                p_archive: archive,
                p_reason: reason,
              });
              if (error) throw new Error(error.message);
              return data;
            }
          : undefined,
    },
    retail: {
      upsertCustomerProfile:
        m.role === "owner" || m.role === "cashier"
          ? async (payload) => {
              const { data, error } = await client.rpc("upsert_customer_profile", {
                p_shop: shop,
                p_customer_id: payload.customerId ?? null,
                p_name: payload.name ?? null,
                p_phone: payload.phone ?? null,
                p_alt_phone: payload.altPhone ?? null,
                p_email: payload.email ?? null,
                p_address: payload.address ?? null,
                p_occupation: payload.occupation ?? null,
                p_notes: payload.notes ?? null,
                p_photo_path: payload.photoPath ?? null,
                p_signature_path: payload.signaturePath ?? null,
                p_status: payload.status ?? "active",
              });
              if (error) throw error;
              return data as Row;
            }
          : undefined,
      upsertDeviceMaster:
        m.role === "owner" || m.role === "clerk"
          ? async (payload) => {
              const { data, error } = await client.rpc("upsert_device_master", {
                p_shop: shop,
                p_brand: payload.brand ?? null,
                p_model: payload.model,
                p_serial: payload.serial,
                p_imei1: payload.imei1 ?? null,
                p_imei2: payload.imei2 ?? null,
                p_branch: payload.branch,
                p_ram_gb: payload.ramGb ?? null,
                p_storage_gb: payload.storageGb ?? null,
                p_color: payload.color ?? null,
                p_purchase_price: payload.purchasePrice ?? null,
                p_down_payment: payload.downPayment ?? null,
                p_purchase_date: payload.purchaseDate ?? null,
                p_warranty_until: payload.warrantyUntil ?? null,
                p_condition: payload.condition ?? "new",
              });
              if (error) throw error;
              return String(data);
            }
          : undefined,
      completeRetailSale:
        m.role === "owner"
          ? async (payload) => {
              const { data, error } = await client.rpc("complete_retail_sale", {
                p_shop: shop,
                p_sale_type: payload.saleType,
                p_customer_id: payload.customerId,
                p_customer_mode: payload.customerMode,
                p_customer_name: payload.customerName,
                p_customer_phone: payload.customerPhone,
                p_customer_alt_phone: payload.customerAltPhone || null,
                p_customer_email: payload.customerEmail || null,
                p_customer_address: payload.customerAddress || null,
                p_customer_occupation: payload.customerOccupation || null,
                p_customer_notes: payload.customerNotes || null,
                p_device_source: payload.deviceSource,
                p_device_id: payload.deviceId,
                p_brand: payload.brand || null,
                p_model: payload.model,
                p_serial: payload.serial,
                p_imei1: payload.imei1 || null,
                p_imei2: payload.imei2 || null,
                p_branch: payload.branch,
                p_ram_gb: payload.ramGb ?? null,
                p_storage_gb: payload.storageGb ?? null,
                p_color: payload.color || null,
                p_imei_override_reason: payload.imeiOverrideReason || null,
                p_price: payload.price,
                p_discount: payload.discount ?? 0,
                p_tax: payload.tax ?? 0,
                p_deposit: payload.deposit,
                p_initial_payment: payload.initialPayment ?? 0,
                p_initial_payment_mode: payload.initialPaymentMode || "cash",
                p_initial_payment_ref: payload.initialPaymentRef || null,
                p_fee: payload.fee,
                p_bps: payload.bps,
                p_months: payload.months,
                p_method: payload.method,
                p_first_due: payload.firstDue,
                p_signer: payload.signer,
                p_enrollment_status: payload.enrollmentStatus,
                p_enrollment_note: payload.enrollmentNote || null,
                p_issue_token: payload.issueToken,
                p_enrollment_reference: payload.enrollmentReference || null,
                p_guarantor: payload.guarantor
                  ? {
                      customer_id: payload.guarantor.customerId || null,
                      name: payload.guarantor.name || null,
                      phone: payload.guarantor.phone || null,
                      relationship_type: payload.guarantor.relationshipType || "Family",
                      role_kind: payload.guarantor.roleKind || "guarantor",
                      accepted: Boolean(payload.guarantor.accepted),
                      acceptance_note: payload.guarantor.acceptanceNote || null,
                      signature_path: payload.guarantor.signaturePath || null,
                    }
                  : null,
              });
              if (error) throw error;
              return data;
            }
          : undefined,
      postSalePayment:
        m.role === "owner" || m.role === "cashier"
          ? async (payload) => {
              const { data, error } = await client.rpc("post_sale_payment", {
                p_shop: shop,
                p_sale_id: payload.saleId,
                p_amount: payload.amount,
                p_ref: payload.ref,
                p_mode: payload.mode ?? "cash",
                p_undo_payment_id: payload.undoPaymentId ?? null,
                p_reason: payload.reason ?? null,
              });
              if (error) throw error;
              return String(data);
            }
          : undefined,
      linkSaleGuarantor:
        m.role === "owner" || m.role === "cashier"
          ? async (payload) => {
              const { data, error } = await client.rpc("link_sale_guarantor", {
                p_shop: shop,
                p_sale_id: payload.saleId,
                p_guarantor_customer_id: payload.guarantorCustomerId ?? null,
                p_name: payload.name ?? null,
                p_phone: payload.phone ?? null,
                p_relationship_type: payload.relationshipType ?? "Family",
                p_role_kind: payload.roleKind ?? "guarantor",
                p_accepted: Boolean(payload.accepted),
                p_acceptance_note: payload.acceptanceNote ?? null,
                p_signature_path: payload.signaturePath ?? null,
              });
              if (error) throw error;
              return String(data);
            }
          : undefined,
      revokeSaleGuarantor:
        m.role === "owner"
          ? async (saleGuarantorId) => {
              const { error } = await client.rpc("revoke_sale_guarantor", {
                p_shop: shop,
                p_sale_guarantor_id: saleGuarantorId,
              });
              if (error) throw error;
            }
          : undefined,
      returnCashSale:
        m.role === "owner"
          ? async (payload) => {
              const { error } = await client.rpc("return_cash_sale", {
                p_shop: shop,
                p_sale_id: payload.saleId,
                p_condition: payload.condition ?? "resalable",
                p_reason: payload.reason,
              });
              if (error) throw error;
            }
          : undefined,
    },
    dataManagement:
      m.role === "owner"
        ? {
            async summary() {
              const { data, error } = await client.rpc("data_management_summary", {
                p_shop: shop,
              });
              if (error) throw new Error(error.message);
              return data;
            },
            async setInventoryIntegration(enabled) {
              const { data, error } = await client.rpc("set_inventory_integration", {
                p_shop: shop,
                p_enabled: enabled,
              });
              if (error) throw new Error(error.message);
              return Boolean(data);
            },
          }
        : undefined,
    deviceFinancing:
      m.role === "owner" || m.role === "cashier"
        ? {
            permissionReview: m.role === "owner"
              ? (loan, signal) => loadCorporatePermissionReview(client, shop, loan, signal)
              : undefined,
            restore:m.role==="owner"?async (loan,reason)=>{
              const {data,error}=await client.rpc("restoration_console",{p_shop:shop,p_loan:loan,p_reason:reason??null});
              if(error)throw new Error(error.message);
              return data;
            }:undefined,
            async commandHistory(loan) {
              const { data, error } = await client.from("device_commands")
                .select("id,command_type,status,queued_at,delivered_at,acked_at,failed_reason")
                .eq("shop", shop).eq("loan", loan).order("seq", { ascending: false }).limit(30);
              if (error) throw error;
              return data;
            },
            async overview() {
              const { data, error } = await client.rpc(
                "device_control_overview",
                { p_shop: shop },
              );
              if (error) throw error;
              return (data ?? []) as DeviceFinancingRow[];
            },
            async slaReport() {
              const { data, error } = await client.rpc("device_sla_report", {
                p_shop: shop,
              });
              if (error) throw error;
              return (data ?? []) as DeviceSlaEvent[];
            },
            async auditLogs() {
              const { data, error } = await client.rpc(
                "export_compliance_audit",
                { p_shop: shop },
              );
              if (error) throw error;
              return (data ?? []) as ComplianceAuditLog[];
            },
            async issueEnrollmentToken(loan) {
              const { data, error } = await client.rpc(
                "issue_device_enrollment_token",
                { p_shop: shop, p_loan: loan },
              );
              if (error) throw error;
              return String(data);
            },
            async queueReminder(loan, channel, note) {
              const { data, error } = await client.rpc(
                "queue_automated_reminder",
                { p_shop: shop, p_loan: loan, p_channel: channel, p_note: note },
              );
              if (error) throw error;
              return String(data);
            },
            async recordNotice(loan, noticeType, channel, note) {
              const { data, error } = await client.rpc(
                "record_device_notice",
                {
                  p_shop: shop,
                  p_loan: loan,
                  p_notice_type: noticeType,
                  p_channel: channel,
                  p_note: note,
                },
              );
              if (error) throw error;
              return String(data);
            },
            async issueCommand(loan, action, reason) {
              const { data, error } = await client.rpc(
                "issue_device_control_command",
                {
                  p_shop: shop,
                  p_loan: loan,
                  p_action: action,
                  p_reason: reason,
                },
              );
              if (error) throw error;
              return String(data);
            },
            async completeCommand(commandId) {
              const { error } = await client.rpc(
                "complete_device_control_command",
                { p_shop: shop, p_command: commandId },
              );
              if (error) throw error;
            },
            async getManualControlMode() {
              const { data, error } = await client.rpc(
                "get_shop_manual_control_mode",
                { p_shop: shop },
              );
              if (error) throw error;
              return Boolean(data);
            },
            async setManualControlMode(enabled) {
              const { data, error } = await client.rpc(
                "set_shop_manual_control_mode",
                { p_shop: shop, p_manual_mode: enabled },
              );
              if (error) throw error;
              return Boolean(data);
            },
            async setQaFixtureMode(loan, enabled, simulatedDpd = 65) {
              const { data, error } = await client.rpc("set_qa_fixture_mode", {
                p_shop: shop,
                p_loan: loan,
                p_enabled: enabled,
                p_simulated_dpd: simulatedDpd,
              });
              if (error) throw error;
              return data as { is_qa_fixture: boolean; qa_simulated_dpd: number };
            },
          }
        : undefined,
    compatibility:
      m.role === "owner" || m.role === "cashier"
        ? {
            async list(params) {
              const { data, error } = await client.rpc("list_device_compatibility", {
                p_shop: shop,
                p_manufacturer: params.manufacturer || "",
                p_status: params.status || "",
                p_search: params.search || "",
                p_limit: params.limit ?? 12,
                p_offset: params.offset ?? 0,
              });
              if (error) throw error;
              return data as { total: number; items: CompatibilityRow[] };
            },
            async upsert(payload) {
              const { data, error } = await client.rpc("upsert_device_compatibility", {
                p_shop: shop,
                p_manufacturer: payload.manufacturer,
                p_model: payload.model,
                p_android_version: payload.androidVersion,
                p_firmware_version: payload.firmwareVersion || "",
                p_app_version: payload.appVersion || "",
                p_capabilities: {},
                p_authorization_status: payload.authorizationStatus,
                p_enrollment_validation: payload.enrollmentValidation,
                p_emergency_access_validation: payload.emergencyAccessValidation,
                p_offline_recovery_validation: payload.offlineRecoveryValidation,
                p_safe_restoration_validation: payload.safeRestorationValidation,
                p_permanent_release_validation: payload.permanentReleaseValidation,
                p_known_limitations: payload.knownLimitations || "",
                p_test_evidence: payload.testEvidence || "",
                p_last_tested_at: payload.lastTestedAt || null,
              });
              if (error) throw error;
              return data as CompatibilityRow;
            },
          }
        : undefined,
    deviceRegistry:
      m.role === "owner" || m.role === "cashier"
        ? {
            async listOverview(params) {
              const { data, error } = await client.rpc("list_registered_devices_overview", {
                p_shop: shop,
                p_search: params.search || "",
                p_status: params.status || "",
                p_limit: params.limit ?? 12,
                p_offset: params.offset ?? 0,
              });
              if (error) throw error;
              return data as { total: number; items: RegisteredDeviceOverviewRow[] };
            },
            issueQrSession:
              m.role === "owner"
                ? async (loan, qrKind, ttlMinutes = 1440) => {
                    const { data, error } = await client.rpc("issue_qr_session", {
                      p_shop: shop,
                      p_loan: loan,
                      p_qr_kind: qrKind,
                      p_ttl_minutes: ttlMinutes,
                    });
                    if (error) throw error;
                    if (qrKind === "customer_link" && data?.loan_id !== loan) {
                      throw new Error("Invitation does not match this agreement.");
                    }
                    return data as {
                      session_id: string;
                      qr_kind: QrKind;
                      code: string;
                      expires_at: string;
                      note: string;
                    };
                  }
                : undefined,
            consumeQrSession:
              m.role === "owner"
                ? async (qrKind, code) => {
                    const { data, error } = await client.rpc("validate_and_consume_qr_session", {
                      p_shop: shop,
                      p_qr_kind: qrKind,
                      p_code: code,
                    });
                    if (error) throw error;
                    return data as {
                      session_id: string;
                      loan_id: string;
                      device_id: string;
                      note: string;
                    };
                  }
                : undefined,
          }
        : undefined,
    async snapshot() {
      const { data, error } = await client.rpc("retail_snapshot", {
        p_shop: shop,
      });
      if (error) throw error;
      if (data.role !== m.role) throw Object.assign(Error("Membership changed"), {code:"42501"});
      return derive(data);
    },
  };
}
