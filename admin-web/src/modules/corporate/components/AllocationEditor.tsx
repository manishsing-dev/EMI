import {useEffect,useMemo,useRef,useState} from "react";
import {ChevronLeft,ChevronRight} from "lucide-react";
import {AlertBanner,Button,LoadingIndicator} from "../../../design-system";
import type {connect} from "../../../shared/lib/hosted";
import {ALLOCATION_PAGE_SIZE,parseAllocationPage,parseAllocationChange,type Allocation} from "../lib/license-allocation";
type Props={client:NonNullable<ReturnType<typeof connect>>;company:string};
export function AllocationEditor(props:Props){return <AllocationPanel key={props.company} {...props}/>;}
function AllocationPanel({client,company}:Props){
 const [open,setOpen]=useState(false),[after,setAfter]=useState<string|null>(null),[revision,setRevision]=useState(0);
 const [message,setMessage]=useState(""),[saving,setSaving]=useState(false);
 const scope=useMemo(()=>({client,company,after,revision}),[client,company,after,revision]);
 const [result,setResult]=useState<{scope:typeof scope;rows:Allocation[]|null;error:boolean}|null>(null);
 const current=result?.scope===scope?result:null,rows=open?current?.rows??null:null,error=open&&current?.error===true;
 const busy=saving||(open&&!current),requestRef=useRef(scope),live=useRef(true),activeClient=useRef(client);requestRef.current=scope;activeClient.current=client;
 useEffect(()=>{live.current=true;setSaving(false);setMessage("");setAfter(null);return()=>{live.current=false;}},[client]);
 useEffect(()=>{
  if(!open)return;
  const abort=new AbortController();setResult(null);
  void(async()=>{
   try{
    const response=await client.rpc("corporate_allocation_page",{p_company:company,p_after:after}).abortSignal(abort.signal);
    if(abort.signal.aborted)return;
    if(response.error)throw Error("Allocation access unavailable");
    setResult({scope,rows:parseAllocationPage(response.data,after),error:false});
   }catch{if(!abort.signal.aborted)setResult({scope,rows:null,error:true});}
  })();return()=>abort.abort();
 },[open,scope,client,company,after]);
  return (
    <details onToggle={e=>{const expanded=e.currentTarget.open;setOpen(expanded);if(!expanded){setResult(null);setRevision(n=>n+1);}}}>
      <summary>Renew or adjust licenses</summary>
      <div className="u-stack-sm">
        {message && <AlertBanner tone="info">{message}</AlertBanner>}
        {open&&busy && <LoadingIndicator label="Updating allocations…" />}
        {open&&error&&<div className="u-stack-sm"><AlertBanner tone="danger">Allocations unavailable. Check access or retry.</AlertBanner><Button variant="outline" size="sm" onClick={()=>setRevision(n=>n+1)}>Retry allocations</Button></div>}
        {open && !busy && !error && rows!==null && rows.length===0 && (
          <p className="ds-caption u-m-0">No allocations on this page.</p>
        )}
        {open && !busy && (rows??[]).slice(0, ALLOCATION_PAGE_SIZE).map((row) => (
          <form
            key={row.id + row.revision}
            className="corp-subcard"
            onSubmit={async (event) => {
              event.preventDefault();
              if(!open||busy||!rows?.some(r=>r.id===row.id&&r.revision===row.revision)||requestRef.current!==scope)return;
              let change;try{change=parseAllocationChange(new FormData(event.currentTarget),row);}catch(e){setMessage(e instanceof Error?e.message:"Review allocation details.");return;}
              setSaving(true);setMessage("");
              try{
                const result=await client.rpc("corporate_update_allocation",{p_company:company,p_id:row.id,p_revision:row.revision,p_seats:change.seats,p_extend:change.extend,p_reason:change.reason});
                if(!live.current||activeClient.current!==client)return;
                setMessage(!result.error?"Allocation updated.":result.error.code==="40001"?"This allocation changed. Review the latest values before retrying.":"Change unavailable. Check current usage, expiration, and requested seats.");
              }catch{if(live.current&&activeClient.current===client)setMessage("Allocation change was not confirmed. Reload before retrying.");}
              finally{if(live.current&&activeClient.current===client){setSaving(false);setRevision(n=>n+1);}}
            }}
          >
            <div className="u-flex-between">
              <strong className="ds-numeric">
                {row.seats.toLocaleString("en-IN")} seats · {row.term}
              </strong>
              <span className="ds-caption ds-numeric">
                Expires {new Date(row.expires_at).toLocaleString("en-IN")}
              </span>
            </div>
            <small className="ds-caption">Latest reason: {row.reason}</small>
            <div className="sa-review-grid">
              <label>
                New capacity
                <input
                  className="ds-input ds-numeric"
                  name="count"
                  type="number"
                  required
                  min={1}
                  max={100000}
                  defaultValue={row.seats}
                />
              </label>
              <label>
                Extension
                <select className="ds-select" name="months">
                  <option value="0">Keep expiry</option>
                  <option value="1">Add one month</option>
                  <option value="12">Add one year</option>
                </select>
              </label>
              <label>
                Change justification
                <input
                  className="ds-input"
                  name="explanation"
                  required
                  minLength={5}
                  maxLength={500}
                />
              </label>
              <Button type="submit" variant="primary" size="sm" loading={busy}>
                Apply change
              </Button>
            </div>
          </form>
        ))}

        {open && (after || (rows && rows.length > ALLOCATION_PAGE_SIZE)) && (
          <div className="provider-actions">
            {after && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                leftIcon={<ChevronLeft size={14} />}
                onClick={() => setAfter(null)}
              >
                First allocations
              </Button>
            )}
            {rows && rows.length > ALLOCATION_PAGE_SIZE && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                rightIcon={<ChevronRight size={14} />}
                onClick={() => setAfter(rows[ALLOCATION_PAGE_SIZE-1].id)}
              >
                Next allocations
              </Button>
            )}
          </div>
        )}
      </div>
    </details>
  );
}

