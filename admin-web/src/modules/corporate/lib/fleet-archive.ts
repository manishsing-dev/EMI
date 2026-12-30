export const FLEET_ARCHIVE_PAGE_SIZE=30;
export const FLEET_ARCHIVE_METRICS=["assets","assigned","bound","reserved","seats","expired_credentials"] as const;
export type FleetCadence="off"|"daily"|"weekly";
export type FleetArchiveData={
 schedule:{cadence:FleetCadence;next_run:string|null}|null;
 reports:{generated_at:string;metrics:Record<typeof FLEET_ARCHIVE_METRICS[number],number>}[];
};
const timestamp=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.(\d{1,6}))?(?:Z|[+-]\d{2}:\d{2})$/;
const date=(x:unknown):x is string=>typeof x==="string"&&x.length<=50&&timestamp.test(x)&&Number.isFinite(Date.parse(x));
const instant=(value:string)=>BigInt(Date.parse(value))*1000n+BigInt((timestamp.exec(value)?.[1]??"").padEnd(6,"0").slice(3)||"0");
const record=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x);
export function parseFleetArchive(value:unknown,before:string|null):FleetArchiveData{
 if(!record(value)||!Array.isArray(value.reports)||value.reports.length>FLEET_ARCHIVE_PAGE_SIZE+1||!(before===null||date(before)))throw Error("Invalid fleet archive");
 const s=value.schedule;
 let schedule:FleetArchiveData["schedule"]=null;
 if(s!==null){
  if(!record(s)||typeof s.cadence!=="string"||!["off","daily","weekly"].includes(s.cadence)||
     !(s.next_run===null||date(s.next_run))||
     (s.cadence==="off"&&s.next_run!==null))throw Error("Invalid fleet schedule");
  schedule={cadence:s.cadence as FleetCadence,next_run:s.next_run as string|null};
 }
 let previous=before===null?null:instant(before);
 const reports=value.reports.map(row=>{
  if(!record(row)||!date(row.generated_at)||(previous!==null&&instant(row.generated_at)>=previous)||!record(row.metrics))throw Error("Invalid fleet snapshot");
  previous=instant(row.generated_at);
  const metrics={} as FleetArchiveData["reports"][number]["metrics"];
  for(const key of FLEET_ARCHIVE_METRICS){
   const n=row.metrics[key];
   if(typeof n!=="number"||!Number.isSafeInteger(n)||n<0)throw Error("Invalid fleet metrics");
   metrics[key]=n;
  }
  // Keep the server's historical snapshot intact rather than inventing ratios
  // or assuming all independently counted metrics obey instantaneous invariants.
  return {generated_at:row.generated_at,metrics};
 });
 return {schedule,reports};
}
