import { test } from "node:test";
import assert from "node:assert/strict";
import { revisionFilter } from "../admin-web/src/shared/lib/realtime.ts";
test("Realtime delivery retries are deduplicated per subscription", () => {
  const first = revisionFilter();
  assert.equal(first(""), false);
  assert.equal(first("a"), true);
  assert.equal(first("b"), true);
  assert.equal(first("a"), false);
  assert.equal(revisionFilter()("a"), true);
});

import { watchShop } from "../admin-web/src/shared/lib/realtime.ts";
test("Channel outage refresh stops on subscribe, hide and unmount", () => {
  let tick!:()=>void, state!:(value:string)=>void;
  const changes:string[]=[], statuses:string[]=[];
  const win = Object.assign(new EventTarget(),{
    setInterval(cb:()=>void,delay:number){assert.equal(delay,60000);tick=cb;return 1},
    clearInterval(id:number){assert.equal(id,1)}
  });
  const doc=Object.assign(new EventTarget(),{hidden:false});
  const channel={on(){return this},subscribe(fn:typeof state){state=fn}};
  const client={channel:()=>channel,removeChannel:()=>{}};
  const descriptors=Object.getOwnPropertyDescriptors(globalThis);
  try{
    for(const [key,value] of Object.entries({window:win,document:doc,navigator:{onLine:true}}))
      Object.defineProperty(globalThis,key,{configurable:true,value});
    const stop=watchShop(client as any,"shop")(x=>changes.push(x),x=>statuses.push(x));
    state("CHANNEL_ERROR"); tick();
    assert.equal(statuses.at(-1),"Periodic refresh");
    state("SUBSCRIBED"); tick();
    assert.equal(statuses.at(-1),"Live");
    state("TIMED_OUT");doc.hidden=true;tick();
    stop();doc.hidden=false;tick();state("SUBSCRIBED");
    assert.deepEqual(changes,["all","all"]);
  }finally{
    for(const key of ["window","document","navigator"]){
      if(descriptors[key])Object.defineProperty(globalThis,key,descriptors[key]);
      else Reflect.deleteProperty(globalThis,key);
    }
  }
});
