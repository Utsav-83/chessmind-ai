import {record,type Game} from "./historyData";
import type {Result,OpeningError} from "./batch";

export type OpeningRow={game:Game;moves:string[];errors:OpeningError[];count:number};
export function openingRows(results:Result[]):OpeningRow[]{
  const seen=new Set<string>();
  return results.flatMap(r=>{
    if(!r.game.standard||seen.has(r.game.id)) return [];
    seen.add(r.game.id);
    const area=r.signals?.areas.opening;
    const errors=r.openingErrors??(area?.example?[area.example]:[]);
    return [{game:r.game,moves:r.openingMoves??[],errors,count:r.openingErrors?.length??area?.errors??0}];
  });
}
export function decision(row:OpeningRow,error:OpeningError){
  const index=(error.number-1)*2+(row.game.color==="Black"?1:0);
  return row.moves[index]===error.played?row.moves.slice(0,index):null;
}
function errorsFor(rows:OpeningRow[]){
  const mistakes=rows.flatMap(row=>row.errors.map(error=>({row,error,prefix:decision(row,error)})))
    .sort((a,b)=>b.error.loss-a.error.loss);
  const occurrences=new Map<string,typeof mistakes>();
  for(const item of mistakes){
    if(!item.prefix) continue;
    const key=[...item.prefix,item.error.played].join(" ");
    if(!occurrences.has(key)) occurrences.set(key,[]);
    occurrences.get(key)!.push(item);
  }
  const repeated=[...occurrences.values()].filter(items=>items.length>=3)
    .map(items=>({...items[0],count:items.length})).sort((a,b)=>b.count-a.count);
  return {mistakes,repeated};
}
// Group by the label the platform supplies, without inferring theory from moves.
function openingName(game:Game,families:boolean){
  const name=(game.openingName||game.opening||"").trim();
  if(!name || /^(undefined|unknown|unclassified)$/i.test(name)) return "Unclassified";
  if(!families) return name;
  const label=name.split(":")[0].trim();
  return label.match(/^.+?\b(?:defen[cs]e|game|opening|gambit|system|attack)\b/i)?.[0]??label;
}
export function repertoire(rows:OpeningRow[],color:string,format:string,families=false){
  const selected=rows.filter(r=>r.game.color===color && (!format||r.game.format===format));
  const byName=new Map<string,OpeningRow[]>();
  for(const r of selected){
    const name=openingName(r.game,families);
    if(!byName.has(name)) byName.set(name,[]);
    byName.get(name)!.push(r);
  }
  const groups=[...byName].map(([name,items])=>{
    const stats=record(items.map(r=>r.game));
    return {name,items,...stats,points:(stats.wins+stats.draws/2)/items.length,
      errors:items.reduce((n,r)=>n+r.count,0),...errorsFor(items)};
  }).sort((a,b)=>b.items.length-a.items.length||a.name.localeCompare(b.name));
  const ranked=groups.filter(g=>g.items.length>=3 && g.name!=="Unclassified").sort((a,b)=>b.points-a.points);
  const best=ranked.length>=2 && ranked[0].points!==ranked.at(-1)?.points?ranked[0]:undefined;
  return {total:selected.length,groups,best,weakest:best?ranked.at(-1):undefined};
}
export function branches(rows:OpeningRow[],prefix:string[]){
  const map=new Map<string,Game[]>();
  for(const row of rows){
    const san=row.moves[prefix.length];
    if(!san||!prefix.every((m,i)=>row.moves[i]===m)) continue;
    if(!map.has(san)) map.set(san,[]);
    map.get(san)!.push(row.game);
  }
  return [...map].map(([san,games])=>({san,count:games.length,...record(games)}))
    .sort((a,b)=>b.count-a.count);
}
