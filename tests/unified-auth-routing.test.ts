import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { PGlite } from "@electric-sql/pglite";
import { bootstrap } from "../admin-web/src/modules/data/lib/demo.ts";
import {
  canAccessLogicalRoute,
  hashForLogicalRoute,
  isNavItemAllowed,
  NAV_ITEMS,
  parseLogicalRoute,
  resolveDefaultRoute,
} from "../admin-web/src/modules/auth/routeResolver.ts";
import type { AccessContext } from "../admin-web/src/modules/auth/types.ts";

test("Route resolver enforces Section 12 priority, GitHub Pages hashes, and strict RBAC without browser storage trust", () => {
  const baseCtx: AccessContext = {
    user_id: "u-1",
    email: "user@example.invalid",
    full_name: "Test User",
    account_status: "active",
    platform_role: null,
    is_platform_owner: false,
    is_super_admin: false,
    organization_id: null,
    organization_role: null,
    organizations: [],
    permissions: [],
    pending_application: null,
    requires_mfa: true,
    mfa_verified: true,
    default_route: "/onboarding",
  };

  assert.equal(resolveDefaultRoute(null, false), "/login");
  assert.equal(resolveDefaultRoute(null, true), "/error");
  assert.equal(resolveDefaultRoute({ ...baseCtx, account_status: "suspended" }, true), "/access-denied");
  assert.equal(resolveDefaultRoute({ ...baseCtx, mfa_verified: false }, true), "/mfa");
  assert.equal(
    resolveDefaultRoute({ ...baseCtx, platform_role: "platform_owner", is_platform_owner: true, is_super_admin: true }, true),
    "/super-admin",
  );
  assert.equal(
    resolveDefaultRoute({ ...baseCtx, platform_role: "platform_admin", is_platform_owner: false, is_super_admin: true }, true),
    "/super-admin",
  );
  assert.equal(resolveDefaultRoute(baseCtx, true), "/onboarding");
  assert.equal(
    resolveDefaultRoute(
      {
        ...baseCtx,
        pending_application: {
          id: "app-1",
          display_name: "Acme",
          legal_name: "Acme Pvt Ltd",
          state: "under_review",
          submitted_at: "2026-12-25T00:00:00Z",
          company_id: null,
        },
      },
      true,
    ),
    "/pending-approval",
  );

  // Hash routing normalization for GitHub Pages refresh & direct links
  assert.deepEqual(parseLogicalRoute("#/super-admin"), { route: "/super-admin", agreementId: null });
  assert.deepEqual(parseLogicalRoute("#/platform-admin"), { route: "/super-admin", agreementId: null });
  assert.deepEqual(parseLogicalRoute("#/agreement/abc-123"), { route: "/sales", agreementId: "abc-123" });
  assert.equal(hashForLogicalRoute("/super-admin"), "#/super-admin");

  // Direct Super Admin URL by sales employee must be denied
  const employeeCtx: AccessContext = {
    ...baseCtx,
    organization_id: "org-a",
    organization_role: "sales_employee",
    legacy_role: "clerk",
    organizations: [
      {
        organization_id: "org-a",
        organization_name: "Company A",
        branches: ["Main"],
        role: "sales_employee",
        legacy_role: "clerk",
        status: "active",
      },
    ],
    permissions: ["organization.read", "sales.read", "sales.create", "devices.register"],
  };
  assert.equal(resolveDefaultRoute(employeeCtx, true), "/workspace");
  assert.equal(canAccessLogicalRoute("/super-admin", employeeCtx, true), false);
  assert.equal(canAccessLogicalRoute("/dashboard", employeeCtx, true), false);
  assert.equal(canAccessLogicalRoute("/sales", employeeCtx, true), true);

  // Forged frontend role flags/storage never bypass AuthContext or routeResolver
  const forgedEmailNoRoleCtx: AccessContext = {
    ...baseCtx,
    email: "msms5476@gmail.com",
    is_platform_owner: false,
    is_super_admin: false,
    platform_role: null,
  };
  assert.equal(canAccessLogicalRoute("/super-admin", forgedEmailNoRoleCtx, true), false);

  // Role-based sidebar hides Super Admin and Cash Management from viewer
  const viewerCtx: AccessContext = {
    ...employeeCtx,
    organization_role: "viewer",
    organizations: [{ ...employeeCtx.organizations[0], role: "viewer" }],
    permissions: ["organization.read"],
  };
  const viewerRoutes = NAV_ITEMS.filter((i) => isNavItemAllowed(i, viewerCtx)).map((i) => i.route);
  assert.equal(viewerRoutes.includes("/super-admin"), false);
  assert.equal(viewerRoutes.includes("/cash"), false);
  assert.equal(viewerRoutes.includes("/sales"), true);
});

test("Unified Auth, Roles, RLS, MFA & Multi-Tenant Context E2E (PGlite)", async (t) => {
  const db = new PGlite({ extensions: { pgcrypto } });
  const ids = {
    ownerPlatform: "40000000-0000-4000-8000-000000000001",
    adminPlatform: "40000000-0000-4000-8000-000000000002",
    companyOwnerA: "40000000-0000-4000-8000-000000000003",
    companyAdminA: "40000000-0000-4000-8000-000000000004",
    salesEmpA: "40000000-0000-4000-8000-000000000005",
    accountantA: "40000000-0000-4000-8000-000000000006",
    viewerA: "40000000-0000-4000-8000-000000000007",
    multiOrgUser: "40000000-0000-4000-8000-000000000008",
    newUser: "40000000-0000-4000-8000-000000000009",
    companyOwnerB: "40000000-0000-4000-8000-000000000010",
  };

  try {
    await db.exec(
      bootstrap +
        `
create schema if not exists storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
alter table storage.objects enable row level security;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,phone text,phone_confirmed_at timestamptz);
create table auth.mfa_factors(id uuid primary key default gen_random_uuid(),user_id uuid references auth.users(id),status text);
insert into auth.users(id,email,email_confirmed_at) values
  ('${ids.ownerPlatform}','owner-plat@example.invalid',now()),
  ('${ids.adminPlatform}','admin-plat@example.invalid',now()),
  ('${ids.companyOwnerA}','owner-a@example.invalid',now()),
  ('${ids.companyAdminA}','cadmin-a@example.invalid',now()),
  ('${ids.salesEmpA}','sales-a@example.invalid',now()),
  ('${ids.accountantA}','acct-a@example.invalid',now()),
  ('${ids.viewerA}','viewer-a@example.invalid',now()),
  ('${ids.multiOrgUser}','multi@example.invalid',now()),
  ('${ids.newUser}','newco@example.invalid',now()),
  ('${ids.companyOwnerB}','owner-b@example.invalid',now());
insert into auth.mfa_factors(user_id, status) values ('${ids.ownerPlatform}', 'verified'), ('${ids.companyOwnerA}', 'verified');
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal',current_setting('test.aal')) $$;
set test.aal='aal2';
set demo.uid='${ids.ownerPlatform}';`,
    );

    const migrationFiles = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort();
    for (const file of migrationFiles) {
      await db.transaction((tx) => tx.exec(readFileSync("supabase/migrations/" + file, "utf8")));
    }

    const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows as any[];
    const asUser = async (uid: string, aal: "aal1" | "aal2", fn: () => Promise<void>) => {
      await db.exec(`set test.aal='${aal}'; set demo.uid='${uid}'; set role authenticated;`);
      try {
        await fn();
      } finally {
        await db.exec("reset role;");
      }
    };

    // Seed Platform Owner & Companies A and B as superuser/service bootstrap
    await db.exec(`
      insert into emilock_private.platform_admins (actor, platform_role, is_active, note)
      values ('${ids.ownerPlatform}', 'platform_owner', true, 'Bootstrap owner test');
    `);

    const appB = await db.query(
      `insert into corporate_private.company_applications(applicant_id, legal_name, display_name, requested_seats, state)
       values ('${ids.companyOwnerB}', 'Beta Corp Pvt Ltd', 'Beta Corp', 10, 'under_review') returning id`,
    );
    const appBId = (appB.rows[0] as any).id;
    await db.exec(`
      insert into corporate_private.company_application_details(application_id, industry, business_type, business_email, business_phone, business_address, registration_number, representative, use_case, estimated_employees, branch_count, ownership_declared_at, ownership_declaration_version)
      values ('${appBId}', 'IT', 'Private', 'b@example.invalid', '9000000001', 'City Center B', 'REG-B', 'Rep B', 'MDM fleet management', 10, 1, now(), 'company-owned-v1');
    `);

    let orgAId = "";
    let orgBId = "";

    await t.test("Company onboarding + approval grants company_owner + product_entitlements", async () => {
      // newUser before application -> /onboarding
      await asUser(ids.newUser, "aal2", async () => {
        const [{ ctx }] = await q("select public.get_my_access_context() as ctx");
        assert.equal(ctx.default_route, "/onboarding");
        assert.equal(ctx.organizations.length, 0);
      });

      let submittedAppId = "";

      // newUser submits application -> /pending-approval (not yet approved!)
      await asUser(ids.newUser, "aal2", async () => {
        const docs = await q("select kind, version from public.corporate_registration_documents()");
        const acceptedVersions = Object.fromEntries(docs.map((d: any) => [d.kind, d.version]));
        const [{ app_id }] = await q(
          "select public.corporate_submit_verified_company($1,$2,$3,$4,$5,$6) as app_id",
          [
            "Alpha Tech Pvt Ltd",
            "Alpha Tech",
            15,
            null,
            {
              industry: "Tech",
              business_type: "Private",
              email: "alpha@example.invalid",
              phone: "9999999999",
              address: "Mumbai Business Park",
              registration_number: "REG-A1",
              representative: "Founder A",
              use_case: "Corporate device fleet safety",
              employees: 15,
              branches: 1,
              accepted_versions: acceptedVersions,
            },
            true,
          ],
        );
        submittedAppId = app_id;
        const [{ ctx }] = await q("select public.get_my_access_context() as ctx");
        assert.equal(ctx.default_route, "/pending-approval");
        assert.equal(ctx.pending_application.state, "submitted");
        assert.equal(ctx.organizations.length, 0);
      });

      // Move to under_review and approve as Platform Owner
      await asUser(ids.ownerPlatform, "aal2", async () => {
        await q("select public.corporate_review_company_application($1, 'under_review', 'Initial review started')", [submittedAppId]);
        const [{ id: approvedA }] = await q(
          "select public.corporate_review_company_application($1, 'approved', 'Verified company documents') as id",
          [submittedAppId],
        );
        orgAId = approvedA;
        const [{ id: approvedB }] = await q(
          "select public.corporate_review_company_application($1, 'approved', 'Verified Beta documents') as id",
          [appBId],
        );
        orgBId = approvedB;
      });

      // newUser now lands directly on /dashboard with company_owner + product_entitlements
      await asUser(ids.newUser, "aal2", async () => {
        const [{ ctx }] = await q("select public.get_my_access_context() as ctx");
        assert.equal(ctx.organization_id, orgAId);
        assert.equal(ctx.organization_role, "company_owner");
        assert.equal(ctx.default_route, "/dashboard");
        assert.ok(ctx.permissions.includes("membership.manage"));
        assert.equal(ctx.organizations[0].product_entitlements.safety_guard_enabled, true);
      });
    });

    await t.test("Platform Owner, delegated Platform Admin, MFA incomplete, and unauthorized admin attempts", async () => {
      // Incomplete MFA (aal1) must NOT leak owner flags or allow super-admin route
      await asUser(ids.ownerPlatform, "aal1", async () => {
        const [{ ctx }] = await q("select public.get_my_access_context() as ctx");
        assert.equal(ctx.mfa_verified, false);
        assert.equal(ctx.is_platform_owner, false);
        assert.equal(ctx.is_super_admin, false);
        assert.equal(ctx.default_route, "/mfa");
      });

      // Verified Platform Owner at aal2
      await asUser(ids.ownerPlatform, "aal2", async () => {
        const [{ ctx }] = await q("select public.get_my_access_context() as ctx");
        assert.equal(ctx.platform_role, "platform_owner");
        assert.equal(ctx.is_platform_owner, true);
        assert.equal(ctx.is_super_admin, true);
        assert.equal(ctx.default_route, "/super-admin");

        // Delegate platform_admin to adminPlatform
        await q("select public.platform_manage_admin($1, 'platform_admin', true, 'Ops platform admin')", [ids.adminPlatform]);
      });

      // Delegated Platform Admin sees platform_admin + /super-admin but is NOT platform_owner
      await asUser(ids.adminPlatform, "aal2", async () => {
        const [{ ctx }] = await q("select public.get_my_access_context() as ctx");
        assert.equal(ctx.platform_role, "platform_admin");
        assert.equal(ctx.is_platform_owner, false);
        assert.equal(ctx.is_super_admin, true);
        assert.equal(ctx.default_route, "/super-admin");

        // Cannot manage other admins (only platform_owner may)
        await assert.rejects(() =>
          q("select public.platform_manage_admin($1, 'platform_admin', true, 'Unauthorized delegation')", [ids.viewerA]),
        );
      });

      // Normal employee cannot call platform_manage_admin, platform_set_user_status, or forge platform_admins row
      await asUser(ids.salesEmpA, "aal2", async () => {
        await assert.rejects(() =>
          q("insert into emilock_private.platform_admins(actor, platform_role) values ($1, 'platform_owner')", [ids.salesEmpA]),
        );
        await assert.rejects(() =>
          q("update public.user_profiles set status = 'suspended' where id = $1", [ids.salesEmpA]),
        );
      });
    });

    await t.test("All standard organization roles, multiple orgs, revocation, suspension & tenant isolation", async () => {
      await db.exec(`
        insert into corporate_private.memberships(company_id, actor_id, role) values
          ('${orgAId}', '${ids.companyAdminA}', 'company_admin'),
          ('${orgAId}', '${ids.salesEmpA}', 'sales_employee'),
          ('${orgAId}', '${ids.accountantA}', 'accountant'),
          ('${orgAId}', '${ids.viewerA}', 'viewer'),
          ('${orgAId}', '${ids.multiOrgUser}', 'sales_employee'),
          ('${orgBId}', '${ids.multiOrgUser}', 'company_admin');
      `);

      await asUser(ids.companyAdminA, "aal2", async () => {
        const [{ ctx }] = await q("select public.get_my_access_context() as ctx");
        assert.equal(ctx.organization_role, "company_admin");
        assert.equal(ctx.default_route, "/dashboard");
      });

      await asUser(ids.salesEmpA, "aal2", async () => {
        const [{ ctx }] = await q("select public.get_my_access_context() as ctx");
        assert.equal(ctx.organization_role, "sales_employee");
        assert.equal(ctx.default_route, "/workspace");
        assert.deepEqual(ctx.permissions, ["devices.register", "organization.read", "sales.create", "sales.read"]);
        assert.equal(ctx.is_super_admin, false);

        // Cross-company access request to orgBId must NOT grant orgBId
        const [{ ctx: crossCtx }] = await q("select public.get_my_access_context($1) as ctx", [orgBId]);
        assert.equal(crossCtx.organization_id, null);
        assert.deepEqual(crossCtx.permissions, []);
      });

      await asUser(ids.accountantA, "aal2", async () => {
        const [{ ctx }] = await q("select public.get_my_access_context() as ctx");
        assert.equal(ctx.organization_role, "accountant");
        assert.equal(ctx.default_route, "/workspace");
        assert.deepEqual(ctx.permissions, ["organization.read", "payments.read", "payments.record", "reports.read"]);
      });

      await asUser(ids.viewerA, "aal2", async () => {
        const [{ ctx }] = await q("select public.get_my_access_context() as ctx");
        assert.equal(ctx.organization_role, "viewer");
        assert.equal(ctx.default_route, "/workspace");
        assert.deepEqual(ctx.permissions, ["organization.read"]);
      });

      // Multi-organization user defaults to /select-organization, then switches cleanly
      await asUser(ids.multiOrgUser, "aal2", async () => {
        const [{ ctx }] = await q("select public.get_my_access_context() as ctx");
        assert.equal(ctx.default_route, "/select-organization");
        assert.equal(ctx.organizations.length, 2);

        const [{ ctx: switched }] = await q("select public.get_my_access_context($1) as ctx", [orgBId]);
        assert.equal(switched.organization_id, orgBId);
        assert.equal(switched.organization_role, "company_admin");
        assert.equal(switched.default_route, "/dashboard");
      });

      // Revoked membership loses access immediately
      await db.exec(`update corporate_private.memberships set revoked_at = now() where company_id = '${orgAId}' and actor_id = '${ids.viewerA}';`);
      await asUser(ids.viewerA, "aal2", async () => {
        const [{ ctx }] = await q("select public.get_my_access_context() as ctx");
        assert.equal(ctx.organizations.length, 0);
        assert.equal(ctx.default_route, "/onboarding");
      });

      // Suspended user is blocked across context & platform checks
      await asUser(ids.ownerPlatform, "aal2", async () => {
        await q("select public.platform_set_user_status($1, 'suspended', 'Policy violation test suspension')", [ids.accountantA]);
      });
      await asUser(ids.accountantA, "aal2", async () => {
        const [{ ctx }] = await q("select public.get_my_access_context() as ctx");
        assert.equal(ctx.account_status, "suspended");
        assert.equal(ctx.default_route, "/access-denied");
        assert.equal(ctx.organizations.length, 0);
        assert.equal(ctx.permissions.length, 0);
      });
    });
  } finally {
    await db.close();
  }
});
