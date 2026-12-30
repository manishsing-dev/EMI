import {useEffect,useMemo,useRef,useState} from "react";
import {ChevronLeft,ChevronRight,Download} from "lucide-react";
import {AlertBanner,Badge,Button,EmptyState,LoadingIndicator} from "../../../design-system";
import type {connect} from "../../../shared/lib/hosted";
import {downloadCorporateCsv} from "../pages/corporate-setup";
import {FLEET_ARCHIVE_PAGE_SIZE,parseFleetArchive,type FleetArchiveData} from "../lib/fleet-archive";
type Props={client:NonNullable<ReturnType<typeof connect>>;company:string;manage:boolean};
export function FleetArchive(props:Props){
 return <FleetArchivePanel key={JSON.stringify([props.company,props.manage])} {...props}/>;
}
function FleetArchivePanel({client,company,manage}:Props){
 const [open,setOpen]=useState(false),[before,setBefore]=useState<string|null>(null),[refresh,setRefresh]=useState(0);
 const [saving,setSaving]=useState(false),[message,setMessage]=useState("");
 const scope=useMemo(()=>({client,company,before,refresh,manage}),[client,company,before,refresh,manage]);
 const [result,setResult]=useState<{scope:typeof scope;archive:FleetArchiveData|null;error:boolean}|null>(null);
 const current=result?.scope===scope?result:null;
 const archive=open?current?.archive??null:null,error=open&&current?.error===true;
 const busy=saving||(open&&!current),page=archive?.reports.slice(0,FLEET_ARCHIVE_PAGE_SIZE)??[];
 const live=useRef(true),activeClient=useRef(client);activeClient.current=client;
 useEffect(()=>{live.current=true;return()=>{live.current=false;}},[client]);
 useEffect(()=>{
  if(!open)return;
  const abort=new AbortController();setResult(null);
  void (async()=>{
   try{
    const response=await client.rpc("corporate_report_archive",{p_company:company,p_before:before}).abortSignal(abort.signal);
    if(abort.signal.aborted)return;
    if(response.error)throw Error("Report archive unavailable");
    setResult({scope,archive:parseFleetArchive(response.data,before),error:false});
   }catch{if(!abort.signal.aborted)setResult({scope,archive:null,error:true});}
  })();
  return()=>abort.abort();
 },[open,scope,client,company,before]);
  return (
    <details
      className="panel"
      onToggle={e=>{const expanded=e.currentTarget.open;setOpen(expanded);if(!expanded){setResult(null);setRefresh(v=>v+1);}}}
    >
      <summary>Scheduled fleet reports</summary>
      <div className="u-stack-sm">
        <p className="ds-caption u-m-0">
          Reports stay in this workspace. Enabling or changing the schedule
          creates a snapshot immediately; later snapshots run within 15 minutes
          of their due time.
        </p>
        {message && <AlertBanner tone="info">{message}</AlertBanner>}
        {error&&<div className="u-stack-sm"><AlertBanner tone="danger">Fleet reports unavailable. Check access or try again.</AlertBanner><Button variant="outline" size="sm" onClick={()=>setRefresh(v=>v+1)}>Retry reports</Button></div>}

        {open && manage && archive && (
          <form
            key={archive.schedule?.cadence}
            className="sa-inline-form"
            onSubmit={async (event) => {
              event.preventDefault();
              const cadence = new FormData(event.currentTarget).get("cadence");
              if(!manage||!archive||busy||!["off","daily","weekly"].includes(String(cadence)))return;
              setSaving(true);setMessage("");
              try{
                const result=await client.rpc("corporate_schedule_reports",{p_company:company,p_cadence:cadence});
                if(!live.current||activeClient.current!==client)return;
                if(result.error)throw Error("Report schedule failed");
                setMessage("Report schedule saved.");
              }catch{if(live.current&&activeClient.current===client)setMessage("Schedule change was not confirmed. Review the latest schedule before retrying.");}
              finally{if(live.current&&activeClient.current===client){setSaving(false);setBefore(null);setRefresh(n=>n+1);}}
            }}
          >
            <label className="sa-field-reason">
              Report interval
              <select
                disabled={busy}
                className="ds-select"
                name="cadence"
                defaultValue={archive.schedule?.cadence ?? "off"}
              >
                <option value="off">Off</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
              </select>
            </label>
            <Button type="submit" variant="primary" size="sm" loading={busy}>
              Save schedule
            </Button>
          </form>
        )}

        {archive?.schedule?.next_run && (
          <p className="ds-caption u-m-0">
            Next due:{" "}
            <strong>
              {new Date(archive.schedule.next_run).toLocaleString("en-IN")}
            </strong>
          </p>
        )}

        {!open ? null : busy ? (
          <LoadingIndicator label="Loading reports…" />
        ) : error ? null : !page.length ? (
          <EmptyState
            title="No saved reports on this page"
            description="Enable a daily or weekly report schedule above to generate snapshots."
          />
        ) : (
          <>
            <div className="u-flex-between">
              <span className="ds-caption ds-numeric">
                {page.length} snapshot{page.length === 1 ? "" : "s"}
              </span>
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Download size={14} />}
                disabled={!archive||busy}
                onClick={() =>
                  downloadCorporateCsv(
                    [
                      [
                        "Generated UTC",
                        "Assets",
                        "Assigned",
                        "Bound",
                        "Reserved",
                        "Seats",
                        "Expired credentials",
                      ],
                      ...page.map(({ generated_at, metrics: m }) => [
                        generated_at,
                        m.assets,
                        m.assigned,
                        m.bound,
                        m.reserved,
                        m.seats,
                        m.expired_credentials,
                      ]),
                    ],
                    "safety-guard-fleet-history.csv",
                  )
                }
              >
                Export CSV
              </Button>
            </div>
            <div className="guard-table">
              <table>
                <thead>
                  <tr>
                    <th>Generated</th>
                    <th>Assets</th>
                    <th>Assigned</th>
                    <th>Bound</th>
                    <th>Reserved</th>
                    <th>Seats</th>
                    <th>Expired</th>
                  </tr>
                </thead>
                <tbody>
                  {page.map(({ generated_at, metrics: m }) => (
                    <tr key={generated_at}>
                      <td className="ds-numeric">
                        <time dateTime={generated_at}>
                          {new Date(generated_at).toLocaleString("en-IN")}
                        </time>
                      </td>
                      <td className="ds-numeric">{m.assets}</td>
                      <td className="ds-numeric">{m.assigned}</td>
                      <td className="ds-numeric">{m.bound}</td>
                      <td className="ds-numeric">{m.reserved}</td>
                      <td className="ds-numeric">{m.seats}</td>
                      <td className="ds-numeric">
                        {m.expired_credentials > 0 ? (
                          <Badge tone="danger">{m.expired_credentials}</Badge>
                        ) : (
                          0
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {open && (before || (archive && archive.reports.length > FLEET_ARCHIVE_PAGE_SIZE)) && (
          <div className="provider-actions">
            {before && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                leftIcon={<ChevronLeft size={14} />}
                onClick={() => setBefore(null)}
              >
                Newest reports
              </Button>
            )}
            {archive && archive.reports.length > FLEET_ARCHIVE_PAGE_SIZE && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                rightIcon={<ChevronRight size={14} />}
                onClick={() => setBefore(page[FLEET_ARCHIVE_PAGE_SIZE-1].generated_at)}
              >
                Older reports
              </Button>
            )}
          </div>
        )}
      </div>
    </details>
  );
}

