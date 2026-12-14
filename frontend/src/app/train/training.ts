import {areas,metrics,type Point} from "../insights/progress";
export function gameWeeks(points:(Point & {clock:boolean})[],format:string){
  return metrics(points,format).weeks.slice(0,2).map(w=>{
    const week=points.filter(g=>g.format===format && g.time>=w.start && g.time<w.start+7*86400000);
    const endings=week.filter(g=>g.areas[areas.indexOf("end")][0]>0);
    return {...w,clock:week.filter(g=>g.clock).length,endGames:endings.length,
      endWins:endings.filter(g=>g.result==="win").length};
  });
}
import type {OpeningRow} from "../insights/repertoire";
import {record,type PersonalPuzzle,type Progress} from "../insights/personal";
import type {trainingSource} from "../insights/bulkActions";

export type Source=NonNullable<Awaited<ReturnType<typeof trainingSource>>>;
export type Mode="mistakes"|"openings"|"puzzles";
export type Level="Beginner"|"Intermediate"|"Advanced";
export type Attempt={key:string;mode:Mode;at:number;seconds:number;won:boolean;theme:string;deviation?:string};
export const score=(a:Attempt[])=>a.length?Math.round(100*a.filter(r=>r.won).length/a.length):null;
export const dayKey=(t:number)=>{
  const d=new Date(t);
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
};
export function streak(a:Attempt[],now:number){
  const days=new Set(a.map(x=>dayKey(x.at)));
  const d=new Date(now);
  if(!days.has(dayKey(now))) d.setDate(d.getDate()-1);
  let n=0;
  while(days.has(dayKey(+d))){n++;d.setDate(d.getDate()-1);}
  return n;
}
export function stats(a:Attempt[],now:number){
  const misses=new Map<string,number>();
  for(const r of a.filter(r=>!r.won)) misses.set(r.theme,(misses.get(r.theme)??0)+1);
  const weak=[...misses].filter(([,n])=>n>=2).sort((a,b)=>b[1]-a[1])[0]?.[0];
  return {weak,today:a.filter(r=>dayKey(r.at)===dayKey(now)).length,
    seconds:a.length?Math.round(a.reduce((sum,r)=>sum+r.seconds,0)/a.length):0};
}
export const openingName=(r:OpeningRow)=>r.game.openingName||r.game.opening||"Other openings";
export function openingSet(rows:OpeningRow[],color:string,name:string,offset:number){
  const eligible=rows.filter(r=>r.game.color===color && openingName(r)===name);
  const start=offset%Math.max(1,eligible.length);
  return [...eligible.slice(start),...eligible.slice(0,start)];
}
export function difficulty(rows:Attempt[]){
  const recent=rows.filter(r=>r.mode==="puzzles").slice(-5);
  const rate=score(recent);
  return recent.length<3 || rate===null?"medium":rate>=80?"hard":rate<50?"easy":"medium";
}
export function adaptive(puzzles:PersonalPuzzle[],rows:Attempt[],now:number){
  const attempts=rows.filter(r=>r.mode==="puzzles");
  const weak=stats(attempts,now).weak;
  const latest=new Map(attempts.map(a=>[a.key,a]));
  let progress:Progress={};
  for(const r of attempts) progress=record(progress,r.key,r.won,r.at);
  const band=["easy","medium","hard"];
  const target=band.indexOf(difficulty(rows));
  function priority(p:PersonalPuzzle){
    const last=latest.get(p.key);
    return (last&&!last.won?100:last?20:0)+(weak && last?.theme===weak?10:0)
      -Math.abs(band.indexOf(p.difficulty)-target);
  }
  return puzzles.filter(p=>!progress[p.key]||progress[p.key].due<=now)
    .sort((a,b)=>priority(b)-priority(a)||(progress[a.key]?.due??0)-(progress[b.key]?.due??0));
}
export function localKey(user:string,site:string,name:string){
  return "chessmind.train.v1:"+JSON.stringify([user,site,name.toLowerCase()]);
}
export function readLocal(key:string):{rows:Attempt[];level:Level}{
  try{
    const data=JSON.parse(localStorage.getItem(key)??"null");
    if(Array.isArray(data?.rows) && ["Beginner","Intermediate","Advanced"].includes(data.level)){
      return {level:data.level,rows:data.rows.filter((r:Attempt)=>r && typeof r.theme==="string" &&
        Number.isFinite(r.at)&&Number.isFinite(r.seconds)&&typeof r.won==="boolean")};
    }
  }catch{ /* The session can still run without storage. */ }
  return {rows:[],level:"Beginner"};
}
