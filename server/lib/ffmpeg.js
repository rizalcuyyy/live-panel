import fs from "node:fs";
import path from "node:path";
import { validateRemoteUrl, detectInputFormat } from "./url-security.js";

const MEDIA_DIR=path.resolve(process.env.MEDIA_DIR||"./media");
const FFMPEG=process.env.FFMPEG_BIN||"ffmpeg";

function safeLocal(value) {
  if(typeof value!=="string" || value.length>512) throw Error("Nama file tidak valid.");
  const base=path.resolve(MEDIA_DIR);
  const full=path.resolve(base,value);
  if(full!==base&&!full.startsWith(base+path.sep)) throw Error("File berada di luar media directory.");
  if(!fs.existsSync(full)) throw Error(`File tidak ditemukan: ${value}`);
  return full;
}

function bitrate(v,d) {
  const value=v??d;
  if(!/^\d+(?:k|M)$/.test(value)) throw Error("Bitrate tidak valid.");
  return value;
}

function integer(v,d,min,max) {
  const n=v==null?d:Number(v);
  if(!Number.isInteger(n)||n<min||n>max) throw Error("Nilai numerik tidak valid.");
  return n;
}

function pushInput(args, input) {
  if(input.type==="file") {
    args.push("-re","-i",safeLocal(input.value));
  } else if(input.type==="url") {
    args.push("-re","-i",input.value);
  } else {
    throw Error("Tipe sumber tidak didukung.");
  }
}

export async function buildFFmpegArgs(body) {
  if(!body?.video || !body?.audio) throw Error("Video dan audio wajib diisi.");
  if(!["file","url"].includes(body.video.type)) throw Error("Tipe video tidak valid.");
  if(!["file","url"].includes(body.audio.type)) throw Error("Tipe audio tidak valid.");

  const allowlist=(process.env.ALLOWED_SOURCE_HOSTS||"").split(",").map(x=>x.trim()).filter(Boolean);

  const video={...body.video};
  const audio={...body.audio};

  if(video.type==="url") video.value=await validateRemoteUrl(video.value,allowlist);
  if(audio.type==="url") audio.value=await validateRemoteUrl(audio.value,allowlist);

  const videoFormat=detectInputFormat(video.value,video.type);
  const audioFormat=detectInputFormat(audio.value,audio.type);

  const args=[];
  if(video.type==="file") args.push("-stream_loop","-1");
  pushInput(args,video);
  if(audio.type==="file") args.push("-stream_loop","-1");
  pushInput(args,audio);

  const codec=body.videoCodec||process.env.VIDEO_CODEC||"libx264";
  if(!["libx264","copy"].includes(codec)) throw Error("Codec video tidak valid.");

  if(codec==="copy") {
    args.push("-c:v","copy");
  } else {
    const vb=bitrate(body.videoBitrate,process.env.VIDEO_BITRATE||"500k");
    const fps=integer(body.fps,Number(process.env.FPS||30),1,120);
    const gop=integer(body.gop,Number(process.env.GOP||60),1,600);
    const allowed=["ultrafast","veryfast","faster","fast","medium"];
    const preset=allowed.includes(body.preset)?body.preset:(process.env.PRESET||"veryfast");
    args.push("-c:v","libx264","-preset",preset,"-b:v",vb,"-maxrate",vb,"-pix_fmt","yuv420p","-r",String(fps),"-g",String(gop));
  }

  const ab=bitrate(body.audioBitrate,process.env.AUDIO_BITRATE||"128k");
  args.push("-c:a","aac","-b:a",ab,"-ar","44100","-f","flv","rtmp://a.rtmp.youtube.com/live2/"+body.youtubeStreamKey);

  return {args,sourceInfo:{videoType:video.type,videoFormat,audioType:audio.type,audioFormat}};
}

export { FFMPEG };
