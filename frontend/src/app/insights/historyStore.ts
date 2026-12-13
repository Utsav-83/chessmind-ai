import {createHash,randomUUID} from "node:crypto";
import {mkdirSync,readFileSync,readdirSync,renameSync,writeFileSync} from "node:fs";
import {resolve,join} from "node:path";
import {gzipSync,gunzipSync} from "node:zlib";
import type {Options,Result} from "./batch";
import type {PrivateDeck} from "./personal";
import {emptyTraining,point,type Player,type Point,type Report,type Saved,type Training} from "./progress";

type Archive=Player & {id:string;time:number;results:Result[];options:Options};
const digest=(s:string)=>createHash("sha256").update(s).digest("hex");
const playerKey=(p:Player)=>digest(p.platform+":"+p.username.toLowerCase());
const valid=(id:string)=>typeof id==="string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);

// Local single-server deployment. Write each replacement beside its destination for atomic renames.
export function historyStore(owner:string,root=process.env.CHESSMIND_PROGRESS_DIR||resolve(process.cwd(),"../tools/chessmind-progress")){
  if(!owner) throw new Error("Missing owner");
  const dir=join(root,digest(owner));
  function load<T>(name:string):T|undefined {
    try {return JSON.parse(gunzipSync(readFileSync(join(dir,name))).toString("utf8"));}
    catch(error){if((error as NodeJS.ErrnoException).code==="ENOENT") return;throw error;}
  }
  function saveFile(name:string,data:unknown){
    mkdirSync(dir,{recursive:true,mode:0o700});
    const tmp=join(dir,randomUUID()+".tmp");
    writeFileSync(tmp,gzipSync(JSON.stringify(data),{level:1}),{mode:0o600});
    renameSync(tmp,join(dir,name));
  }
  function list():Saved[]{
    let names:string[];
    try {names=readdirSync(dir);}
    catch(error){if((error as NodeJS.ErrnoException).code==="ENOENT") return [];throw error;}
    return names.filter(n=>n.endsWith(".meta")).flatMap(n=>load<Saved>(n)??[]).sort((a,b)=>b.time-a.time);
  }
  const training=(p:Player)=>load<Training>(playerKey(p)+".training")??emptyTraining();
  return {
    list,training,
    read:(id:string)=>valid(id)?load<Archive>(id+".review"):undefined,
    deck:(id:string)=>valid(id)?load<PrivateDeck>(id+".deck"):undefined,
    saveDeck(id:string,deck:PrivateDeck){
      if(!valid(id)) throw new Error("Invalid review");
      saveFile(id+".deck",deck);
    },
    save(archive:Archive){
      const {id,platform,username,time,results}=archive;
      if(!valid(id)) throw new Error("Invalid review");
      saveFile(id+".review",archive);
      saveFile(id+".points",results.map(point));
      saveFile(id+".meta",{id,platform,username,time,count:results.length});
    },
    update(player:Player,change:(training:Training)=>void){
      const value=training(player);
      change(value);
      saveFile(playerKey(player)+".training",value);
      return value;
    },
    progress(player:Player):Report {
      const reviews=list().filter(r=>playerKey(r)===playerKey(player));
      const games=new Map<string,Point>();
      for(const r of reviews) for(const g of load<Point[]>(r.id+".points")??[]){
        if(!games.has(g.id)) games.set(g.id,g);
      }
      return {reviews,games:[...games.values()],training:training(player)};
    }
  };
}
