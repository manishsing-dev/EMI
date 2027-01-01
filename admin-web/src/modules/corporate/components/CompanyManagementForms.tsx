import type { FormEvent } from "react";
import { Badge, Button } from "../../../design-system";
import type { PlatformCompany as Company } from "../lib/platform-overview";

export function CompanyManagementForms({
  company,
  busy,
  allocateSeats,
  updateProducts,
  change,
}: {
  company: Company;
  busy: boolean;
  allocateSeats: (
    event: FormEvent<HTMLFormElement>,
    company: Company,
  ) => Promise<void>;
  updateProducts: (
    event: FormEvent<HTMLFormElement>,
    company: Company,
  ) => Promise<void>;
  change: (
    event: FormEvent<HTMLFormElement>,
    company: Company,
  ) => Promise<void>;
}) {
  return (
    <div className="sa-company-card-forms">
      {company.state === "active" && (
        <>
          <form
            className="sa-inline-form"
            onSubmit={(event) => void allocateSeats(event, company)}
          >
            <div className="sa-manage-section-heading">
              <h3>License allocation</h3>
              <p>Add seats with an expiry date and an audit reason.</p>
            </div>
            <label className="sa-field-compact">
              Seats
              <input
                className="ds-input ds-numeric"
                name="seats"
                type="number"
                min={1}
                max={100000}
                defaultValue={10}
                required
              />
            </label>
            <label className="sa-field-compact">
              Days
              <input
                className="ds-input ds-numeric"
                name="days"
                type="number"
                min={1}
                max={3650}
                defaultValue={365}
                required
              />
            </label>
            <label className="sa-field-reason">
              Reason
              <input
                className="ds-input"
                name="reason"
                minLength={5}
                maxLength={500}
                defaultValue="Initial license allocation"
                required
              />
            </label>
            <Button type="submit" variant="primary" size="sm" loading={busy}>
              Allocate seats
            </Button>
          </form>

          <form
            className="sa-inline-form"
            onSubmit={(event) => void updateProducts(event, company)}
          >
            <div className="sa-manage-section-heading">
              <h3>Product access</h3>
              <p>
                Choose the desired entitlements before saving. Current
                per-product values are not shown.
              </p>
            </div>
            <div className="sa-product-toggles">
              <label className="ds-chip-option sa-product-toggle">
                <input name="salesteam" type="checkbox" defaultChecked />
                <span>SalesTeam</span>
              </label>
              <label className="ds-chip-option sa-product-toggle">
                <input name="safety_guard" type="checkbox" defaultChecked />
                <span>Safety Guard</span>
              </label>
              <Badge tone="neutral">Family Guard: Deferred</Badge>
            </div>
            <input
              name="reason"
              type="hidden"
              value="Platform product update"
            />
            <Button type="submit" variant="outline" size="sm" disabled={busy}>
              Save products
            </Button>
          </form>
        </>
      )}

      {company.state !== "pending" && (
        <form
          className="sa-inline-form"
          onSubmit={(event) => void change(event, company)}
        >
          <div className="sa-manage-section-heading">
            <h3>Company access</h3>
            <p>
              Suspension blocks workspace access and new enrollments. Existing
              device access stays in place.
            </p>
          </div>
          <label className="sa-field-reason">
            Access change reason
            <input
              className="ds-input"
              name="reason"
              minLength={5}
              maxLength={500}
              placeholder="Audit reason (min 5 characters)"
              required
            />
          </label>
          <Button
            type="submit"
            variant={company.state === "active" ? "danger" : "outline"}
            size="sm"
            disabled={busy}
          >
            {company.state === "active"
              ? "Suspend access"
              : "Reactivate access"}
          </Button>
        </form>
      )}
    </div>
  );
}
