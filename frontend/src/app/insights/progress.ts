import {estimatedAccuracy,type Result} from "./batch";
import type {Area,Profile} from "./profile";
import type {Progress} from "./personal";
import type {PublicPlayer} from "./search";

export type Player=Pick<PublicPlayer,"username"|"platform">;
export type Saved=Player & {id:string;time:number;count:number};
export type PracticeDay={area:Profile["focus"][number]["area"];exercise:"compare"|"recall"|"reflect"|"apply"};
export type Training={
  plans?:Record<string,PracticeDay[]>;
  goal:number;days:Record<string,number>;progress:Progress;
  attempts:{key:string;at:number;won:boolean;themes:string[];opponent:string;number:number}[];
};
export const emptyTraining=():Training=>({goal:3,days:{},progress:{},attempts:[]});
export const areas:Area[]=["opening","middle","end","tactics","defense","lead"];
export function point(r:Result) {
  const {id,time,format,result,rating,rated}=r.game;
  return {id,time,format,result,rating:rated && rating?rating:null,moves:r.moves,loss:r.loss,
    blunders:r.blunders,areas:areas.map(a=>{
      const stats=r.signals?.areas[a];
      return [stats?.moves??0,stats?.errors??0];
    })};
}
export type Point=ReturnType<typeof point>;
export type Report={games:Point[];reviews:Saved[];training:Training};
const day=86400000;
const midnight=(t:number)=>Math.floor(t/day)*day;
const monday=(t:number)=>midnight(t)-(new Date(t).getUTCDay()+6)%7*day;
export const dateLabel=(t:number)=>new Date(t).toISOString().slice(0,10);
function summary(group:Point[]) {
  const sums=group.reduce((s,g)=>({moves:s.moves+g.moves,loss:s.loss+g.loss,blunders:s.blunders+g.blunders}),
    {moves:0,loss:0,blunders:0});
  const rates={} as Record<Area,number|null>;
  areas.forEach((a,i)=>{
    const moves=group.reduce((n,g)=>n+g.areas[i][0],0);
    const errors=group.reduce((n,g)=>n+g.areas[i][1],0);
    rates[a]=moves?Math.round(1000*errors/moves)/10:null;
  });
  const wins=group.filter(g=>g.result==="win").length;
  const losses=group.filter(g=>g.result==="loss").length;
  return {games:group.length,wins,losses,draws:group.length-wins-losses,
    accuracy:Number.parseFloat(estimatedAccuracy(sums)),blunders:sums.blunders,areas:rates};
}
export function metrics(points:Point[],format:string) {
  const games=points.filter(g=>g.format===format).sort((a,b)=>a.time-b.time||a.id.localeCompare(b.id));
  const buckets=new Map<number,Point[]>();
  for(const game of games){
    const start=monday(game.time);
    if(!buckets.has(start)) buckets.set(start,[]);
    buckets.get(start)!.push(game);
  }
  const weeks=[...buckets].reverse().map(([start,group])=>({start,...summary(group)}));
  const size=Math.min(10,Math.floor(games.length/2));
  return {games,weeks,size,recent:size?summary(games.slice(-size)):null,
    before:size?summary(games.slice(-2*size,-size)):null};
}
export function trainingStats(t:Training,now=Date.now()){
  const today=midnight(now);
  const days=new Set([...Object.values(t.days),...t.attempts.map(a=>a.at)].map(midnight));
  let streak=0;
  for(let cursor=days.has(today)?today:today-day;days.has(cursor);cursor-=day) streak++;
  const weekDays=[...days].filter(d=>d>=monday(now)&&d<=today).length;
  const themes=new Map<string,{attempts:number;wins:number;thisWeek:number;lastWeek:number}>();
  const start=monday(now);
  for(const a of t.attempts) for(const name of a.themes){
    const count=themes.get(name)??{attempts:0,wins:0,thisWeek:0,lastWeek:0};
    count.attempts++;
    if(a.won){
      count.wins++;
      if(a.at>=start && a.at<=now) count.thisWeek++;
      else if(a.at>=start-7*day && a.at<start) count.lastWeek++;
    }
    themes.set(name,count);
  }
  return {weekDays,streak,themes:[...themes],solved:t.attempts.filter(a=>a.won).length};
}
