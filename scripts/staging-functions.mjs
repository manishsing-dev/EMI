import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
mkdirSync("supabase/.temp",{recursive:true});
for(const name of ["integration-health","razorpay-sandbox","push-dispatch","sign-restore-code"]){
 const src=file=>readFileSync("supabase/functions/"+name+"/"+file,"utf8");
 const code=src("index.ts").replace(/^import .* from "\.\/(\w+\.ts)";/gm,(_,file)=>src(file).replace("if (import.meta.main) Deno.serve(health);",""));
 if((code.match(/Deno\.serve\(/g)||[]).length!==1)throw Error(name);
 for(const ext of ["ts","txt"])writeFileSync("supabase/.temp/"+name+"."+ext,code+"\n// end "+name+"\n");
}
