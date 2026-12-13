import type {Result} from "./batch";

export type Area="opening"|"middle"|"end"|"tactics"|"defense"|"lead";
type Choice="check"|"capture"|"quiet";
type Evidence={number:number;played:string;best:string;line:string;loss:number};
export type Signals={
  first?:string;
  tracks_trades?:boolean;
  choices:Record<Choice,number>;
  examples:Partial<Record<Choice,Evidence>>;
  areas:Partial<Record<Area|"trade",{moves:number;errors:number;loss:number;example?:Evidence}>>;
};
type Sample=Result & {signals:Signals};
type Example={id:string;opponent:string;side:string;time:number;format:string;move?:Evidence};
type Focus={area:Area|"clock"|"conversion";affected:number;eligible:number;confidence:number;
  priority:number;examples:Example[]};
const confidence=(n:number)=>Math.round(100*n/(n+5));
const example=(row:Sample,move?:Evidence):Example=>({
  id:row.game.id,opponent:row.game.opponent,side:row.game.color,time:row.game.time,format:row.game.format,move,
});

export function buildProfile(results:Result[],now=Date.now()) {
  const seen=new Set<string>();
  const rows=results.filter((row):row is Sample=>{
    if (!row.signals || !row.game.standard || seen.has(row.game.id)) return false;
    seen.add(row.game.id);
    return true;
  });
  const weight=(row:Sample)=>Math.pow(0.5,Math.max(0,now-row.game.time)/2592000000);
  const choices={quiet:0,check:0,capture:0};
  let choiceGames=0;
  for (const {signals} of rows) {
    const c=signals.choices;
    if (c.quiet+c.capture+c.check) choiceGames++;
    choices.quiet+=c.quiet;
    choices.check+=c.check;
    choices.capture+=c.capture;
  }
  const opportunities=choices.quiet+choices.check+choices.capture;
  const direct=(choices.check+choices.capture)/(opportunities || 1);
  const label=direct>=0.5?"Checks and captures first":direct<=1/3?"Quiet moves first":"Mixed approach";
  const kind=direct>=0.5?(choices.check>choices.capture?"check":"capture"):"quiet";
  const sample=rows.find(r=>r.signals.examples[kind]);
  const style=choiceGames>=3 && opportunities>=20 ? {
    label,choices,opportunities,confidence:confidence(choiceGames),games:choiceGames,
    example:sample && example(sample,sample.signals.examples[kind]),
  }:null;
  const openings=["White","Black"].flatMap(side=>{
    const first=rows.filter(r=>r.game.color===side && r.signals.first);
    const counts=new Map<string,number>();
    for(const r of first) counts.set(r.signals.first!,1+(counts.get(r.signals.first!)??0));
    const [top]=[...counts].sort((a,b)=>b[1]-a[1]);
    return top && first.length>=3?[{side,move:top[0],count:top[1],games:first.length}]:[];
  });
  const focus:Focus[]=[];
  const areas:Area[]=["opening","middle","end","tactics","defense","lead"];
  const metrics=areas.map(area=>{
    let moves=0,errors=0,loss=0,eligible=0,cost=0;
    const examples:Example[]=[];
    for(const row of rows) {
      const entry=row.signals.areas[area];
      if (!entry?.moves) continue;
      eligible++;
      moves+=entry.moves;
      errors+=entry.errors;
      loss+=entry.loss;

      if (entry.errors && entry.example) {
        examples.push(example(row,entry.example));
        cost+=weight(row)*entry.example.loss;
      }
    }
    const n=examples.length;
    if(n>=3 && errors/moves>=0.05) {
      examples.sort((a,b)=>b.move!.loss-a.move!.loss);
      focus.push({area,affected:n,eligible,confidence:confidence(n),
        priority:cost/moves*confidence(n),examples:examples.slice(0,2)});
    }
    return {area,moves,errors,loss,eligible,confidence:confidence(eligible)};
  });
  const leading=rows.filter(r=>r.signals.areas.lead);
  const dropped=leading.filter(r=>r.game.result!=="win");
  const losses=rows.filter(r=>r.game.result==="loss");
  const flags=losses.filter(r=>r.game.timeout);
  function outcome(area:"clock"|"conversion",affected:Sample[],eligible:Sample[]) {
    const n=affected.length;
    if(n<3 || n/eligible.length<0.2) return;
    const total=(list:Sample[])=>list.reduce((sum,r)=>sum+weight(r),0);
    focus.push({area,affected:n,eligible:eligible.length,confidence:confidence(n),
      priority:total(affected)/eligible.length*10*confidence(n),
      examples:affected.slice(0,2).map(r=>example(r))});
  }
  outcome("clock",flags,losses);
  outcome("conversion",dropped,leading);
  focus.sort((a,b)=>b.priority-a.priority);
  return {games:rows.length,style,openings,metrics,leads:leading.length,converted:leading.length-dropped.length,
    losses:losses.length,timeouts:flags.length,focus};
}
export type Profile=ReturnType<typeof buildProfile>;
