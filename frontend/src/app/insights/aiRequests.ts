import {execFile} from "node:child_process";
import {createHash} from "node:crypto";
import {resolve} from "node:path";

export function aiProvider(): "NVIDIA"|undefined {
  if(process.env.NVIDIA_API_KEY?.trim()) return "NVIDIA";
}

export const failures={
  engine:"Stockfish could not verify this move. Select a recorded move and try again.",
  missing:"No AI provider is configured.",
  access:"Check the API key and model access.",
  limit:"NVIDIA rate limit reached. Try again in a minute.",
  model:"Check the configured model and request settings.",
  service:"The AI service is unavailable. Try again later.",
  connection:"Could not reach the AI service.",
  timeout:"The AI request timed out. Try again.",
  invalid:"The answer did not pass validation."
};
export type Failure={error:string};

export function worker<T>(mode:"question"|"plan"|"move"|"train",data:object,valid:(value:T)=>boolean):Promise<T|Failure> {
  return new Promise(resolveResult=>{
    const fail=(error:string)=>resolveResult({error});
    const child=execFile("python",["-m",mode==="train"?"app.engine.training":"app.services.insights_ai",mode],{
      cwd:resolve(process.cwd(),"../backend"),timeout:mode==="move"?12000:18000,windowsHide:true,maxBuffer:16384,
    },(error,stdout)=>{
      if(error) return fail(error.killed?failures.timeout:failures.service);
      try {
        const result=JSON.parse(stdout);
        if(result?.error && Object.hasOwn(failures,result.error)) return fail(failures[result.error as keyof typeof failures]);
        if(result && valid(result)) return resolveResult(result);
      } catch { /* Reject malformed worker output without logging private data. */ }
      fail(failures.invalid);
    });
    child.stdin?.on("error",()=>fail(failures.service));
    child.stdin?.end(JSON.stringify(data));
  });
}

// Cache only validated choices and schedules. Questions and account IDs stay out of map keys.
const cache=new Map<string,{expires:number;value:object}>();
const pending=new Map<string,Promise<object>>();
const cooldown=new Map<string,number>();
const hash=(text:string)=>createHash("sha256").update(text).digest("hex");

export async function requestAI<T extends object>(owner:string,mode:"question"|"plan",data:object,
  valid:(value:T)=>boolean):Promise<T|Failure>{
  if(!aiProvider()) return {error:failures.missing};
  const account=hash(process.env.NVIDIA_API_KEY!.trim());
  const key=hash(JSON.stringify([account,process.env.NVIDIA_MODEL,owner,mode,data]));
  const cached=cache.get(key);
  if(cached && cached.expires>Date.now()) return cached.value as T;
  if(cached) cache.delete(key);
  const current=pending.get(key);
  if(current) return current as Promise<T|Failure>;
  if((cooldown.get(account)??0)>Date.now()) return {error:failures.limit};
  cooldown.delete(account);
  if(pending.size>=4) return {error:"AI is busy. Try again shortly."};
  const task=worker(mode,data,valid).catch(()=>({error:failures.service}));
  pending.set(key,task);
  try {
    const value=await task;
    if("error" in value){
      if(value.error===failures.limit) cooldown.set(account,Date.now()+60_000);
    }else{
      if(cache.size>=256) cache.delete(cache.keys().next().value!);
      cache.set(key,{expires:Date.now()+600_000,value});
    }
    return value;
  }finally{pending.delete(key);}
}
