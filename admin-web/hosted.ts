import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { derive, type Workspace, type Row, type Operation } from "./model";

export function connect() {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key?.startsWith("sb_publishable_")) return null;
  const endpoint = new URL(url);
  if (
    endpoint.protocol !== "https:" &&
    !["localhost", "127.0.0.1"].includes(endpoint.hostname)
  )
    return null;
  // Recovery links open in a second tab. Only share the temporary PKCE verifier.
  const target = (k: string) =>
    k.endsWith("-code-verifier") ? localStorage : sessionStorage;
  const storage = {
    getItem: (k: string) => target(k).getItem(k),
    setItem: (k: string, v: string) => target(k).setItem(k, v),
    removeItem: (k: string) => target(k).removeItem(k),
  };
  return createClient(url, key, {
    auth: {
      flowType: "pkce",
      storage,
      storageKey: "emiguard-staff",
      detectSessionInUrl: false,
      autoRefreshToken: true,
      persistSession: true,
    },
  });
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
    user,
    signOut,
    changeShop,
    execute,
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
      async upload(customer, file) {
        const extensions: Record<string, string> = {
          "application/pdf": "pdf",
          "image/png": "png",
          "image/jpeg": "jpg",
        };
        const extension = extensions[file.type];
        if (!extension || file.size === 0 || file.size > 5 * 1024 * 1024)
          throw new Error("Select a PDF, JPG or PNG under 5 MB.");
        const { error } = await client.storage
          .from("kyc-private")
          .upload(
            shop + "/" + customer + "/" + crypto.randomUUID() + "." + extension,
            file,
            { upsert: false, contentType: file.type },
          );
        if (error) throw error;
      },
      async download(customer, name) {
        const { data, error } = await client.storage
          .from("kyc-private")
          .download(shop + "/" + customer + "/" + name);
        if (error) throw error;
        return data;
      },
      async financial(kind, id) {
        const { data, error } = await client
          .from("financial_documents")
          .select("id,kind,issued_at,payload")
          .eq("shop", shop)
          .eq("kind", kind)
          .eq("source_id", id)
          .maybeSingle();
        if (error) throw error;
        return data;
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
    async snapshot() {
      const { data, error } = await client.rpc("retail_snapshot", {
        p_shop: shop,
      });
      if (error) throw error;
      if (data.role !== m.role) throw Error("Membership changed");
      return derive(data);
    },
  };
}
