import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { buildFFmpegArgs, FFMPEG } from "./lib/ffmpeg.js";

const ROOT=path.resolve(".");
const PORT=Number(process.env.PORT||3000);
const HOST=process.env.HOST||"127.0.0.1";
const PASSWORD=process.env.PANEL_PASSWORD||"";
const INTERNAL_TOKEN=process.env.UPSTREAM_API_TOKEN||"";
const DATA_DIR=path.resolve(process.env.DATA_DIR||"./data");
const MAX=Number(process.env.MAX_STREAMS||30);
const MAX_RESTARTS=Number(process.env.MAX_RESTARTS||5);
const RESTART_DELAY=Number(process.env.RESTART_DELAY_MS||5000);

if(!PASSWORD && !INTERNAL_TOKEN) throw Error("PANEL_PASSWORD atau UPSTREAM_API_TOKEN harus diatur.");

await fs.mkdir(DATA_DIR,{recursive:true});
const streamsFile=path.join(DATA_DIR,"streams.json");
const sessionsFile=path.join(DATA_DIR,"sessions.json");
let streams={},sessions={};

try{streams=JSON.parse(await fs.readFile(streamsFile,"utf8"))}catch{await fs.writeFile(streamsFile,"{}")}
try{sessions=JSON.parse(await fs.readFile(sessionsFile,"utf8"))}catch{await fs.writeFile(sessionsFile,"{}")}

const jobs=new Map();
const saveStreams=()=>fs.writeFile(streamsFile,JSON.stringify(streams,null,2));
const saveSessions=()=>fs.writeFile(sessionsFile,JSON.stringify(sessions,null,2));

function rid(prefix=""){return prefix+crypto.randomBytes(32).toString("base64url")}
function equal(a,b){const x=Buffer.from(a||""),y=Buffer.from(b||"");return x.length===y.length&&crypto.timingSafeEqual(x,y)}
function getCookie(req,name){const raw=req.headers.cookie||"";const item=raw.split(";").map(x=>x.trim()).find(x=>x.startsWith(name+"="));return item?decodeURIComponent(item.slice(name.length+1)):""}
function validSession(req){
  const id=getCookie(req,"hk_session");
  if(!id||!sessions[id])return false;
  if(Date.now()>sessions[id].expiresAt){delete sessions[id];saveSessions();return false}
  return true;
}
function authenticated(req){
  if(validSession(req))return true;
  const h=req.headers.authorization||"";
  return INTERNAL_TOKEN && h.startsWith("Bearer ") && equal(h.slice(7),INTERNAL_TOKEN);
}
function publicStream(s){const {input,...safe}=s;return safe}

async function start(body){
  const active=[...jobs.values()].filter(j=>["running","restarting"].includes(j.record.status)).length;
  if(active>=MAX)throw Error(`Batas ${MAX} stream tercapai.`);

  const key=String(body.youtubeStreamKey||"");
  if(!/^[A-Za-z0-9._-]{8,200}$/.test(key))throw Error("YouTube Stream Key tidak valid.");

  const {args,sourceInfo}=await buildFFmpegArgs({...body,youtubeStreamKey:key});
  const id=rid("lv_");
  const child=spawn(FFMPEG,args,{stdio:["ignore","ignore","pipe"]});
  const record={
    id,status:"running",pid:child.pid,
    createdAt:new Date().toISOString(),
    startedAt:new Date().toISOString(),
    restartCount:0,lastError:"",
    sourceInfo,
    input:body
  };
  const job={child,record,stderr:""};
  jobs.set(id,job);streams[id]=record;await saveStreams();

  child.stderr.on("data",d=>job.stderr=(job.stderr+d.toString()).slice(-5000));
  child.on("exit",()=>exitJob(id));
  return publicStream(record);
}

async function exitJob(id){
  const job=jobs.get(id);if(!job)return;
  job.record.pid=null;job.record.lastError=job.stderr;

  if(job.record.stopRequested){job.record.status="stopped";streams[id]=job.record;return saveStreams()}
  if(job.record.restartCount>=MAX_RESTARTS){job.record.status="failed";streams[id]=job.record;return saveStreams()}

  job.record.status="restarting";job.record.restartCount++;streams[id]=job.record;await saveStreams();

  setTimeout(async()=>{
    try{
      const {args}=await buildFFmpegArgs(job.record.input);
      const child=spawn(FFMPEG,args,{stdio:["ignore","ignore","pipe"]});
      job.child=child;job.stderr="";
      job.record.status="running";job.record.pid=child.pid;job.record.startedAt=new Date().toISOString();
      streams[id]=job.record;await saveStreams();
      child.stderr.on("data",d=>job.stderr=(job.stderr+d.toString()).slice(-5000));
      child.on("exit",()=>exitJob(id));
    }catch(e){
      job.record.status="failed";job.record.lastError=e.message;streams[id]=job.record;await saveStreams();
    }
  },RESTART_DELAY);
}

const app=Fastify({logger:false,bodyLimit:65536});
await app.register(fastifyStatic,{root:path.join(ROOT,"public"),prefix:"/"});

app.get("/health",async()=>({success:true,service:"hozinking-live-panel",time:new Date().toISOString()}));

app.post("/auth/login",async(req,reply)=>{
  if(!PASSWORD)return reply.code(503).send({success:false,error:"Password authentication belum dikonfigurasi."});
  if(!equal(String(req.body?.password||""),PASSWORD))return reply.code(401).send({success:false,error:"Password salah."});
  const sid=rid();
  sessions[sid]={createdAt:Date.now(),expiresAt:Date.now()+7*24*60*60*1000};
  await saveSessions();
  reply.header("Set-Cookie",`hk_session=${encodeURIComponent(sid)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=604800`);
  return {success:true};
});

app.post("/auth/logout",async(req,reply)=>{
  const sid=getCookie(req,"hk_session");if(sid)delete sessions[sid];await saveSessions();
  reply.header("Set-Cookie","hk_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0");
  return {success:true};
});

app.get("/auth/session",async(req)=>({authenticated:validSession(req)}));

app.addHook("onRequest",async(req,reply)=>{
  if(req.url==="/"||req.url.startsWith("/auth/")||req.url==="/health")return;
  if(!authenticated(req))return reply.code(401).send({success:false,error:"Unauthorized"});
});

app.get("/",async(req,reply)=>{
  if(!validSession(req))return reply.code(401).send("Unauthorized");
  return reply.sendFile("index.html");
});

app.get("/v1/streams",async()=>({success:true,streams:Object.values(streams).map(publicStream)}));

app.post("/v1/streams",async(req,reply)=>{
  try{return reply.code(201).send({success:true,stream:await start(req.body||{})})}
  catch(e){return reply.code(400).send({success:false,error:e.message})}
});

app.post("/v1/streams/:id/stop",async(req,reply)=>{
  const j=jobs.get(req.params.id);
  if(!j)return reply.code(404).send({success:false,error:"Proses stream tidak ditemukan."});
  j.record.stopRequested=true;j.record.status="stopping";streams[j.record.id]=j.record;await saveStreams();
  if(!j.child.killed)j.child.kill("SIGTERM");
  return {success:true};
});

app.delete("/v1/streams/:id",async(req,reply)=>{
  const id=req.params.id;
  if(jobs.get(id)?.record.status==="running")return reply.code(409).send({success:false,error:"Hentikan stream terlebih dahulu."});
  if(!streams[id])return reply.code(404).send({success:false,error:"Stream tidak ditemukan."});
  delete streams[id];jobs.delete(id);await saveStreams();return {success:true};
});

app.setErrorHandler((e,req,reply)=>{console.error(e);reply.code(500).send({success:false,error:"Internal server error."})});

process.on("SIGTERM",()=>{for(const j of jobs.values())if(!j.child.killed)j.child.kill("SIGTERM");setTimeout(()=>process.exit(0),10000)});
process.on("SIGINT",()=>{for(const j of jobs.values())if(!j.child.killed)j.child.kill("SIGTERM");setTimeout(()=>process.exit(0),10000)});

if(process.argv.includes("--check")){console.log("Configuration check OK");process.exit(0)}
await app.listen({host:HOST,port:PORT});
console.log(`HozinKing Live Panel: http://${HOST}:${PORT}`);
