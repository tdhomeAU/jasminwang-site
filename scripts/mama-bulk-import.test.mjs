import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {createHmac} from "node:crypto";
import {onRequest} from "../functions/api/mama/[[path]].js";
import {planImport,normalizeImport} from "../src/mama-bulk-import.js";
import {parseHistory,medicationPairs} from "../dist/mama/bulk-import.js";

const bp=(date,time,sys,dia)=>({type:"bp",date,time,sys:String(sys),dia:String(dia)});
const med=(date,time,drug,dose)=>({type:"med",date,time,drug,dose,state:"已服"});
const date="2020-01-02", now=Date.parse("2020-01-03T00:00:00Z");
test("invalid, duplicates, possible same-day repeats and dose conflicts never auto-import",()=>{
 const a=bp(date,"06:00",145,75);
 assert.equal(normalizeImport(bp("2020-02-31","06:00",145,75),now),null);
 assert.equal(normalizeImport(bp(date,"06:00",65,75),now),null);
 assert.equal(normalizeImport(med(date,"07:00","药物甲","2"),now),null);
 const r=planImport([a,bp(date,"06:30",145,75),bp(date,"06:00",147,75),bp(date,"15:15",125,72),med(date,"07:00","沙库","2片"),{...bp(date,"16:15",130,72),needsReview:true}], [a,med(date,"07:00","沙库巴曲缬沙坦钠片","1片")],now);
 assert.deepEqual(r.map(x=>x.status),["duplicate","conflict","conflict","ready","conflict","review"]);
});
test("source JSON preserves ambiguous times and medication units; CSV quotes parse",()=>{
 const parsed=parseHistory(JSON.stringify({blood_pressure_records:[{date,time:null,systolic_mmHg:145,diastolic_mmHg:75,time_as_written:"1:00",verification:"needs_review"}],medication_records:[{date,time:"07:30",medication_name_as_written:"示例药",dose_quantity_as_written:2,dose_unit:null}]}));
 assert.equal(parsed[0].time,"");assert.equal(parsed[0].needsReview,true);assert.equal(parsed[1].dose,"2");assert.equal(parsed[1].needsReview,true);
 assert.deepEqual(parseHistory('日期,时间（北京）,高压 mmHg,低压 mmHg\n2020-01-02,06:00,145,75'),[{type:"bp",date,time:"06:00",sys:"145",dia:"75"}]);
});
test("comparison uses actual closest pre and post readings and never treats same-time record as before or after",()=>{
 const m=med(date,"07:20","沙库巴曲缬沙坦钠片","2片");
 const rows=[bp(date,"06:00",145,75),m,bp(date,"07:20",147,75),bp(date,"09:30",135,72),bp(date,"15:00",125,70)];
 const [pair]=medicationPairs(rows,"沙库巴曲缬沙坦钠片");
 assert.equal(pair.before.time,"06:00");assert.equal(pair.after.time,"09:30");assert.equal(pair.delta,-10);
});
const host="https://feature-mama-voice-care-v1.jasminwang-site.pages.dev",secret="mock-secret";
function cookie(role){
 const val=role+"."+String(Date.now()+3600000)+".mocknonce123456";
 return "mama_session="+val+"."+createHmac("sha256",secret).update(val).digest("base64url");
}
function makeDb(){
 const sqlite=new DatabaseSync(":memory:");
 sqlite.exec("CREATE TABLE mama_health_records(id TEXT PRIMARY KEY, kind TEXT, content TEXT, created_at TEXT)");
 const db={
  prepare(sql){
   const state={sql,args:[],bind(...args){this.args=args;return this;},
    async all(){return {results:sqlite.prepare(this.sql).all(...this.args)}},
    async first(){return sqlite.prepare(this.sql).get(...this.args)||null},
    async run(){return {meta:{changes:Number(sqlite.prepare(this.sql).run(...this.args).changes)}}}};
   return state;
  },
  async batch(stmts){
   sqlite.exec("BEGIN");try{const results=[];for(const stmt of stmts)results.push(await stmt.run());sqlite.exec("COMMIT");return results;}catch(e){sqlite.exec("ROLLBACK");throw e;}
  }
 };
 return {sqlite,db};
}
const invoke=(env,role,body,origin=host,site=host)=>onRequest({env,request:new Request(site+"/api/mama/import",{method:"POST",headers:{...(origin?{Origin:origin}:{}),...(role?{Cookie:cookie(role)}:{}),"Content-Type":"application/json"},body:JSON.stringify(body)})});
test("batch endpoint requires existing member session and same origin, preview makes no writes, commit dedups",async()=>{
 const {sqlite,db}=makeDb();const env={MAMA_SESSION_SECRET:secret,MAMA_DB:db};const entries=[bp(date,"06:00",145,75),bp(date,"10:00",132,72),med(date,"07:20","药物甲","1片")];
 const body={action:"preview",entries};
 assert.equal((await invoke(env,null,body)).status,401);
 assert.equal((await invoke(env,"guest",body)).status,403);
 assert.equal((await invoke(env,"member",body,"https://other.example")).status,403);
 assert.equal((await invoke(env,"member",body,"")).status,403);
 assert.equal((await invoke(env,"member",{action:"commit",entries})).status,400);
 const preview=await invoke(env,"member",body);assert.equal(preview.status,200);
 assert.deepEqual((await preview.json()).plan.map(x=>x.status),["ready","ready","ready"]);
 assert.equal(sqlite.prepare("SELECT count(*) n FROM mama_health_records").get().n,0);
 let commit=await invoke(env,"member",{action:"commit",confirmed:true,entries});assert.equal(commit.status,200);
 assert.equal((await commit.json()).saved,3);
 assert.equal(sqlite.prepare("SELECT count(*) n FROM mama_health_records").get().n,3);
 commit=await invoke(env,"member",{action:"commit",confirmed:true,entries});assert.equal((await commit.json()).saved,0);
 assert.equal(sqlite.prepare("SELECT count(*) n FROM mama_health_records").get().n,3);
 const conflict=await invoke(env,"member",{action:"commit",confirmed:true,entries:[bp(date,"06:00",146,76)]});assert.equal((await conflict.json()).saved,0);
 sqlite.close();
});
