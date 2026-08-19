import dns from "node:dns/promises";
import net from "node:net";

const MAX_URL_LENGTH = 2048;
const MAX_REDIRECTS = 3;
const ALLOWED_SCHEMES = new Set(["http:", "https:"]);

function ipv4ToInt(ip) {
  const p=ip.split(".").map(Number);
  return (((p[0]*256+p[1])*256+p[2])*256+p[3])>>>0;
}

function ipv4InRange(ip,start,end) {
  const n=ipv4ToInt(ip);
  return n>=ipv4ToInt(start)&&n<=ipv4ToInt(end);
}

function isPrivateIPv4(ip) {
  return [
    ["0.0.0.0","0.255.255.255"],
    ["10.0.0.0","10.255.255.255"],
    ["100.64.0.0","100.127.255.255"],
    ["127.0.0.0","127.255.255.255"],
    ["169.254.0.0","169.254.255.255"],
    ["172.16.0.0","172.31.255.255"],
    ["192.0.0.0","192.0.0.255"],
    ["192.168.0.0","192.168.255.255"],
    ["198.18.0.0","198.19.255.255"],
    ["224.0.0.0","255.255.255.255"]
  ].some(([a,b])=>ipv4InRange(ip,a,b));
}

function isPrivateIPv6(ip) {
  const x=ip.toLowerCase();
  return x==="::" || x==="::1" || x.startsWith("fc") || x.startsWith("fd") || x.startsWith("fe80:");
}

function validPort(u) {
  return !u.port || u.port==="80" || u.port==="443";
}

function validateSyntax(raw) {
  if(typeof raw!=="string" || raw.length<8 || raw.length>MAX_URL_LENGTH) throw Error("URL tidak valid.");
  const u=new URL(raw);
  if(!ALLOWED_SCHEMES.has(u.protocol)) throw Error("Hanya URL HTTP/HTTPS yang didukung.");
  if(!u.hostname) throw Error("Hostname URL tidak valid.");
  if(!validPort(u)) throw Error("Port URL tidak diizinkan.");
  if(u.username || u.password) throw Error("Credential dalam URL tidak diizinkan.");
  return u;
}

async function resolveAndBlock(hostname) {
  const host=hostname.toLowerCase().replace(/\.$/,"");
  if(host==="localhost" || host.endsWith(".localhost") || host==="metadata.google.internal") {
    throw Error("Hostname internal tidak diizinkan.");
  }

  if(net.isIP(host)===4 && isPrivateIPv4(host)) throw Error("Alamat IPv4 privat/reserved tidak diizinkan.");
  if(net.isIP(host)===6 && isPrivateIPv6(host)) throw Error("Alamat IPv6 lokal/reserved tidak diizinkan.");

  const records=await dns.lookup(host,{all:true,verbatim:true});
  if(!records.length) throw Error("Hostname tidak dapat di-resolve.");

  for(const r of records) {
    if(r.family===4 && isPrivateIPv4(r.address)) throw Error("Hostname mengarah ke IPv4 privat/reserved.");
    if(r.family===6 && isPrivateIPv6(r.address)) throw Error("Hostname mengarah ke IPv6 lokal/reserved.");
  }
}

function allowedHost(hostname, allowlist) {
  const h=hostname.toLowerCase().replace(/\.$/,"");
  return allowlist.some(x=>{
    const a=x.toLowerCase().replace(/\.$/,"");
    return h===a || h.endsWith("."+a);
  });
}

export async function validateRemoteUrl(raw, allowlist) {
  const u=validateSyntax(raw);
  if(!allowedHost(u.hostname,allowlist)) throw Error("Hostname sumber belum ada di allowlist.");
  await resolveAndBlock(u.hostname);

  let current=u.toString();
  for(let i=0;i<=MAX_REDIRECTS;i++) {
    const res=await fetch(current,{method:"HEAD",redirect:"manual"});
    if([301,302,303,307,308].includes(res.status)) {
      const loc=res.headers.get("location");
      if(!loc) throw Error("Redirect tidak memiliki Location.");
      const next=new URL(loc,current);
      if(next.protocol!==u.protocol && !ALLOWED_SCHEMES.has(next.protocol)) throw Error("Skema redirect tidak diizinkan.");
      if(!allowedHost(next.hostname,allowlist)) throw Error("Redirect keluar dari allowlist.");
      await resolveAndBlock(next.hostname);
      current=next.toString();
      continue;
    }
    if(res.status>=200 && res.status<500) return current;
    throw Error("Sumber URL tidak dapat diakses.");
  }
  throw Error("Terlalu banyak redirect.");
}

export function detectInputFormat(value, explicitType) {
  const lower=String(value).split("?")[0].split("#")[0].toLowerCase();
  if(/\.m3u8$/.test(lower)) return "hls";
  if(/\.mpd$/.test(lower)) return "dash";
  if(/\.mp4$/.test(lower)) return "mp4";
  if(/\.mkv$/.test(lower)) return "mkv";
  if(/\.webm$/.test(lower)) return "webm";
  if(["audio","file"].includes(explicitType)) return "generic";
  return "generic";
}
