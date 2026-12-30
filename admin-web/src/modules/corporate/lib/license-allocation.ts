export const ALLOCATION_PAGE_SIZE=20;
export type Allocation={id:string;term:"custom"|"monthly"|"annual";seats:number;expires_at:string;revision:number;reason:string};
const uuid=(x:unknown):x is string=>typeof x==="string"&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
export function parseAllocationPage(value:unknown,after:string|null):Allocation[]{
 if(!Array.isArray(value)||value.length>ALLOCATION_PAGE_SIZE+1||(after!==null&&!uuid(after)))throw Error("Invalid allocation page");
 let prior=after?.toLowerCase()??"";
 return value.map(row=>{
  if(!row||typeof row!=="object"||Array.isArray(row)||!uuid(row.id)||row.id.toLowerCase()<=prior||
   !["custom","monthly","annual"].includes(row.term)||!Number.isInteger(row.seats)||row.seats<1||row.seats>100000||
   !Number.isInteger(row.revision)||row.revision<1||row.revision>2147483647||
   typeof row.expires_at!=="string"||row.expires_at.length>50||!Number.isFinite(Date.parse(row.expires_at))||
   typeof row.reason!=="string"||row.reason.length>2000||Array.from(row.reason.trim()).length<5||Array.from(row.reason.trim()).length>500)throw Error("Invalid allocation row");
  prior=row.id.toLowerCase();
  return {id:row.id,term:row.term,seats:row.seats,expires_at:row.expires_at,revision:row.revision,reason:row.reason};
 });
}
export function parseAllocationChange(fields:FormData,row:Allocation){
 const count=fields.get("count"),months=fields.get("months"),explanation=fields.get("explanation");
 if(typeof count!=="string"||!/^[0-9]{1,6}$/.test(count)||typeof months!=="string"||!["0","1","12"].includes(months)||typeof explanation!=="string")throw Error("Enter valid seats, extension and a reason.");
 const seats=Number(count),extend=Number(months),reason=explanation.trim();
 if(seats<1||seats>100000||Array.from(reason).length<5||Array.from(reason).length>500||
   (extend===0&&(seats===row.seats||Date.parse(row.expires_at)<=Date.now())))throw Error("Choose a valid seat adjustment or renewal and provide a reason.");
 return {seats,extend,reason};
}
