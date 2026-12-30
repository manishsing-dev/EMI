import {useEffect,useMemo,useState} from "react";
import {Badge,Button,LoadingIndicator} from "../../../design-system";
import type {connect} from "../../../shared/lib/hosted";
import {ASSIGNMENT_HISTORY_LIMIT,parseAssignmentHistory,type AssignmentHistoryEntry} from "../lib/asset-history";
type Props={client:NonNullable<ReturnType<typeof connect>>;company:string;asset:string;revision:number};
export function AssetHistory({client,company,asset,revision}:Props){
  const [open,setOpen]=useState(false),[retry,setRetry]=useState(0);
  const scope=useMemo(()=>({client,company,asset,revision,retry}),[client,company,asset,revision,retry]);
  type State={scope:typeof scope;entries:AssignmentHistoryEntry[]|null;error:boolean};
  const [result,setResult]=useState<State|null>(null);
  const current=result?.scope===scope?result:null;
  useEffect(()=>{
    if(!open)return;
    const abort=new AbortController();
    setResult(null);
    void (async()=>{
      try{
        const response=await client.rpc("corporate_saas_asset_history",{p_company:company,p_asset:asset}).abortSignal(abort.signal);
        if(abort.signal.aborted)return;
        if(response.error)throw Error("History unavailable");
        const entries=parseAssignmentHistory(response.data);
        setResult({scope,entries,error:false});
      }catch{
        if(!abort.signal.aborted)setResult({scope,entries:null,error:true});
      }
    })();
    return ()=>abort.abort();
  },[open,scope,client,company,asset]);
  return <details onToggle={event=>{
    const expanded=event.currentTarget.open;
    setOpen(expanded);
    if(!expanded){setResult(null);setRetry(value=>value+1);}
  }}>
    <summary>Recent assignments</summary>
    {open&&(current?.error?<div className="u-stack-sm"><span role="alert" className="ds-caption">Assignment history unavailable. Check access or try again.</span><Button variant="outline" size="sm" onClick={()=>setRetry(value=>value+1)}>Retry history</Button></div>
    :!current?.entries?<LoadingIndicator label="Loading assignment history…"/>
    :current.entries.length===0?<span className="ds-caption" role="status">No assignments.</span>
    :<><p className="ds-caption">Latest {current.entries.length} assignment{current.entries.length===1?"":"s"}{current.entries.length===ASSIGNMENT_HISTORY_LIMIT?" (limited to 50)":"."}</p><ol className="corp-history-list">
      {current.entries.map((entry,index)=><li key={entry.assigned_at+":"+index}><code className="ds-mono">{entry.employee_code}</code> · <time dateTime={entry.assigned_at} className="ds-numeric">{new Date(entry.assigned_at).toLocaleString("en-IN")}</time> – {entry.returned_at?<time dateTime={entry.returned_at} className="ds-numeric">{new Date(entry.returned_at).toLocaleString("en-IN")}</time>:<Badge tone="success">Current assignment</Badge>}</li>)}
    </ol></>)}
  </details>;
}
