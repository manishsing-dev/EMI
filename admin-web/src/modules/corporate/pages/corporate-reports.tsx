import { useEffect, useState } from "react";
import type { connect } from "../../../shared/lib/hosted";
import { downloadCorporateCsv } from "./corporate-setup";

type Props = { client: NonNullable<ReturnType<typeof connect>>; company: string };
type Allocation = { id:string; term:string; seats:number; expires_at:string; revision:number; reason:string };
type Compliance = { asset_tag:string; device_name:string; enrollment:string; policy_version:number|null;
  provider_status:string; observed_at:string|null; notice_version:number|null; acknowledgement:string };

export function AllocationEditor({ client, company }: Props) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Allocation[]>([]);
  const [after, setAfter] = useState<string|null>(null);
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    let current = true;
    setBusy(true);
    void (async () => {
      const result = await client.rpc("corporate_allocation_page", {p_company:company, p_after:after});
      if (!current) return;
      setRows(result.data ?? []);
      if (result.error) setMessage("Could not load allocations.");
      setBusy(false);
    })();
    return () => { current = false; };
  }, [company,client,open,after,revision]);
  return <details onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>Renew or adjust licenses</summary>
    {message && <p role="status">{message}</p>}
    {busy && <p role="status">Updating allocations…</p>}
    {!busy && !rows.length && <p>No allocations on this page.</p>}
    {rows.slice(0,20).map(row => <form key={row.id+row.revision} onSubmit={async event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      setBusy(true);
      const result = await client.rpc("corporate_update_allocation", {
        p_company:company,p_id:row.id,p_revision:row.revision,p_seats:Number(fields.get("count")),
        p_extend:Number(fields.get("months")),p_reason:fields.get("explanation"),
      });
      setMessage(!result.error ? "Allocation updated." : result.error.code === "40001"
        ? "This allocation changed. Review the latest values before retrying."
        : "Change unavailable. Check current usage, expiration and requested seats.");
      setRevision(n => n+1);
    }}>
      <p>{row.term} · {row.seats} seats · Expires {new Date(row.expires_at).toLocaleString()}</p>
      <small>Latest reason · {row.reason}</small>
      <label>New capacity <input name="count" type="number" required min={1} max={100000} defaultValue={row.seats} /></label>
      <label>Extension <select name="months">
        <option value="0">Keep expiry</option><option value="1">Add one month</option><option value="12">Add one year</option>
      </select></label>
      <label>Change justification <input name="explanation" required minLength={5} maxLength={500} /></label>
      <button disabled={busy}>Apply license change</button>
    </form>)}
    {after && <button disabled={busy} onClick={() => setAfter(null)}>First allocations</button>}
    {rows.length>20 && <button disabled={busy} onClick={() => setAfter(rows[19].id)}>Next allocations</button>}
  </details>;
}

export function ComplianceReport({client,company,revision}: Props & {revision:number}) {
  const [open,setOpen]=useState(false);
  const [after,setAfter]=useState<string|null>(null);
  const [exceptions,setExceptions]=useState(false);
  const [rows,setRows]=useState<Compliance[]|null>(null);
  const [failed,setFailed]=useState(false);
  const [refresh,setRefresh]=useState(0);
  useEffect(() => {
    if (!open) return;
    let current=true;
    setRows(null);
    setFailed(false);
    void (async () => {
      const result=await client.rpc("corporate_compliance_page",{p_company:company,p_after:after,p_exceptions:exceptions});
      if (!current) return;
      setFailed(!!result.error);
      setRows(result.data);
    })();
    return () => {current=false;};
  },[client,company,after,exceptions,open,revision,refresh]);
  const page=rows?.slice(0,50) ?? [];
  return <details id="company-compliance" className="panel" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>Compliance report</summary>
    <p>Provider observations reflect the latest published policy. An unconfirmed policy has no matching device receipt.</p>
    <label><input type="checkbox" checked={exceptions} onChange={e => {setAfter(null);setExceptions(e.target.checked);}} /> Only exceptions</label>
    <button onClick={() => setRefresh(n=>n+1)}>Refresh report</button>
    {failed ? <p role="alert">Report unavailable. Check report permissions.</p> : !rows ? <p role="status">Loading report…</p> :
      !rows.length ? <p>No matching assets.</p> : <>
      <button onClick={() => downloadCorporateCsv([
        ["Tag","Device","Enrollment","Policy","Provider outcome","Observed UTC","Notice","Acknowledgement"],
        ...page.map(r=>[r.asset_tag,r.device_name,r.enrollment,r.policy_version,r.provider_status,r.observed_at,r.notice_version,r.acknowledgement])
      ],"safety-guard-compliance.csv")}>Export compliance page</button>
      <div className="guard-table" tabIndex={0} role="region" aria-label="Compliance by asset">
        <table><thead><tr><th>Asset</th><th>Enrollment</th><th>Policy evidence</th><th>Disclosure</th></tr></thead>
        <tbody>{page.map(r=><tr key={r.asset_tag}><th scope="row">{r.asset_tag} · {r.device_name}</th><td>{r.enrollment}</td>
          <td>{r.policy_version && "v"+r.policy_version+" · "}{r.provider_status}
            {r.observed_at && <small> · {new Date(r.observed_at).toLocaleString()}</small>}</td>
          <td>{r.notice_version && "v"+r.notice_version+" · "}{r.acknowledgement}</td></tr>)}</tbody></table>
      </div>
    </>}
    {after && <button onClick={() => setAfter(null)}>First report page</button>}
    {rows && rows.length>50 && <button onClick={() => setAfter(rows[49].asset_tag)}>Next report page</button>}
  </details>;
}

type Entry={employee_code:string; assigned_at:string; returned_at:string|null};
export function AssetHistory({client,company,asset,revision}:Props & {asset:string; revision:number}) {
  const [open,setOpen]=useState(false);
  const [entries,setEntries]=useState<Entry[]|null>(null);
  const [error,setError]=useState(false);
  useEffect(()=>{
    if (!open) return;
    let current=true;
    setEntries(null);
    setError(false);
    void (async()=>{
      const result=await client.rpc("corporate_saas_asset_history",{p_company:company,p_asset:asset});
      if(current){setEntries(result.data);setError(!!result.error);}
    })();
    return ()=>{current=false;};
  },[client,company,asset,open,revision]);
  return <details onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>Recent assignments</summary>
    {error ? "History unavailable." : !entries ? "Loading…" : !entries.length ? "No assignments." :
      <ol>{entries.map(e=><li key={e.assigned_at}>{e.employee_code} · {new Date(e.assigned_at).toLocaleString()} – {e.returned_at ? new Date(e.returned_at).toLocaleString() : "Current"}</li>)}</ol>}
  </details>;
}

type ReportArchive = {
  schedule: {cadence:string; next_run:string|null}|null;
  reports: {generated_at:string;metrics:{assets:number;assigned:number;bound:number;reserved:number;seats:number;expired_credentials:number}}[];
};

export function FleetArchive({client,company,manage}:Props & {manage:boolean}) {
  const [open,setOpen]=useState(false);
  const [archive,setArchive]=useState<ReportArchive|null>(null);
  const [before,setBefore]=useState<string|null>(null);
  const [refresh,setRefresh]=useState(0);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  useEffect(()=>{
    if (!open) return;
    let current=true;
    setBusy(true);
    void (async()=>{
      const result=await client.rpc("corporate_report_archive",{p_company:company,p_before:before});
      if(!current) return;
      setArchive(result.data);
      if(result.error) setMessage("Could not load fleet reports.");
      setBusy(false);
    })();
    return ()=>{current=false;};
  },[client,company,before,refresh,open]);
  const page=archive?.reports.slice(0,30) ?? [];
  return <details className="panel" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>Scheduled fleet reports</summary>
    <p>Reports stay in this workspace. Enabling or changing the schedule creates a snapshot immediately. Later snapshots run within 15 minutes of their due time.</p>
    {message && <p role="status">{message}</p>}
    {manage && archive && <form key={archive.schedule?.cadence} onSubmit={async event=>{
      event.preventDefault();
      const cadence=new FormData(event.currentTarget).get("cadence");
      setBusy(true);
      const result=await client.rpc("corporate_schedule_reports",{p_company:company,p_cadence:cadence});
      setMessage(result.error ? "Could not update the schedule." : "Report schedule saved.");
      setBusy(false);
      setBefore(null);
      setRefresh(n=>n+1);
    }}>
      <label>Report interval<select name="cadence" defaultValue={archive.schedule?.cadence ?? "off"}>
        <option value="off">Off</option><option value="daily">Daily</option><option value="weekly">Weekly</option>
      </select></label>
      <button disabled={busy}>Save report schedule</button>
    </form>}
    {archive?.schedule?.next_run && <p>Next due {new Date(archive.schedule.next_run).toLocaleString()}</p>}
    {busy ? <p role="status">Loading reports…</p> : !page.length ? <p>No saved reports on this page.</p> : <>
      <button onClick={()=>downloadCorporateCsv([
        ["Generated UTC","Assets","Assigned","Bound","Reserved","Seats","Expired credentials"],
        ...page.map(({generated_at,metrics:m})=>[generated_at,m.assets,m.assigned,m.bound,m.reserved,m.seats,m.expired_credentials])
      ],"safety-guard-fleet-history.csv")}>Export fleet history page</button>
      <ul>{page.map(({generated_at,metrics:m})=><li key={generated_at}>
        <time dateTime={generated_at}>{new Date(generated_at).toLocaleString()}</time> · {m.assets} assets · {m.assigned} assigned · {m.bound} bound · {m.reserved} reserved · {m.seats} seats · {m.expired_credentials} expired credentials
      </li>)}</ul>
    </>}
    {before && <button disabled={busy} onClick={()=>setBefore(null)}>Newest reports</button>}
    {archive && archive.reports.length>30 && <button disabled={busy} onClick={()=>setBefore(page[29].generated_at)}>Older reports</button>}
  </details>;
}

type SeatRequest = {
  id:string; company_id:string; company_name:string; seats:number; reason:string; state:string; response:string|null;
};

export function SeatRequests({client,company}: {client:Props["client"]; company?:string}) {
  const [rows,setRows] = useState<SeatRequest[]|null>(null);
  const [revision,setRevision] = useState(0);
  const [busy,setBusy] = useState(false);
  const [status,setStatus] = useState("");
  const [open,setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    let active = true;
    void client.rpc("corporate_seat_requests",{p_company:company ?? null}).then(({data,error})=>{
      if (!active) return;
      setRows(data);
      if (error) setStatus("Seat requests unavailable.");
    });
    return ()=>{active=false;};
  },[client,company,open,revision]);

  return <details className="panel" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>{company ? "Request additional seats" : "Pending seat requests"}</summary>
    {status && <p role="status">{status}</p>}
    {!rows ? !status && <p role="status">Loading seat requests…</p> : <>
      {company && !rows.some(row=>row.state==="pending") && <form onSubmit={async event=>{
        event.preventDefault();
        const form=event.currentTarget;
        const fields=new FormData(form);
        setBusy(true);
        const {error}=await client.rpc("corporate_request_seats",{
          p_company:company,p_seats:Number(fields.get("quantity")),p_reason:fields.get("reason"),
        });
        setBusy(false);
        setStatus(error ? "Could not submit the seat request." : "Seat request sent.");
        if (!error) form.reset();
        setRevision(n=>n+1);
      }}>
        <label>Additional seats<input name="quantity" type="number" min={1} max={100000} required /></label>
        <label>Request reason<input name="reason" minLength={5} maxLength={500} required /></label>
        <button disabled={busy}>Submit seat request</button>
      </form>}
      {!rows.length && <p>No seat requests.</p>}
      {rows.map(row=><article key={row.id}>
        <p>{row.company_name} · {row.seats} additional seats · {row.state}</p>
        <p>{row.reason}</p>
        {row.response && <p>{row.response}</p>}
        {!company && <form onSubmit={async event=>{
          event.preventDefault();
          const fields=new FormData(event.currentTarget);
          setBusy(true);
          const {error}=await client.rpc("corporate_review_seats",{
            p_company:row.company_id,p_request:row.id,p_decision:fields.get("decision"),p_response:fields.get("response"),
          });
          setBusy(false);
          setStatus(error ? "Could not review the seat request." : "Seat request reviewed.");
          setRevision(n=>n+1);
        }}>
          <label>Seat request decision<select name="decision">
            <option value="monthly">Approve one month</option><option value="annual">Approve one year</option><option value="declined">Decline</option>
          </select></label>
          <label>Reviewer response<input name="response" minLength={5} maxLength={500} required /></label>
          <button disabled={busy}>Save seat decision</button>
        </form>}
      </article>)}
    </>}
  </details>;
}
