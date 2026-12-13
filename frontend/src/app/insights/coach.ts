import type {Result} from "./batch";
import {estimatedAccuracy} from "./batch";
import {buildProfile,type Area,type Profile} from "./profile";
import {topics} from "./topics";

export const intents=["practice","lower","higher","loss","style","accuracy","trade","conversion","clock",
  "opening","middle","end","tactics","defense","lead","game","blunder","other"] as const;
type Topic=typeof intents[number];
export type Context={topic:Topic;offset:number;side?:string;format?:string;opponent?:string;number?:number};
type Example=Profile["focus"][number]["examples"][number];
export type Response={text:string;advice?:string;example?:Example;context:Context;more:boolean;scope:string};
const patterns:[Topic,RegExp][]=[
  ["lower",/lower.rated|weaker|lower rating|lower elo/],
  ["higher",/higher.rated|stronger|higher rating|higher elo/],
  ["trade",/\btrad(e|ing)|exchang/],["conversion",/convert|conversion|winning position|throw away|blow.*lead/],
  ["clock",/flagging|flagged|clock|time trouble|time management|on time|time out|timeout/],
  ["opening",/opening|repertoire/],["end",/end ?game|ending/],["middle",/middle ?game/],
  ["defense",/defen|under pressure/],["lead",/advantage|protect.*lead/],["tactics",/tactic|missed mate|checkmate/],
  ["style",/style|aggressive|passive|quiet/],["accuracy",/accura/],["blunder",/blunder/],
  ["loss",/\blos(e|s|ing|t)/],["practice",/improv|weak|practi|train|reach|stuck|focus|work on|priorit|mistake|getting better/],
];
const describe=(r:Result,move?:Example["move"]):Example=>({
  id:r.game.id,opponent:r.game.opponent,side:r.game.color,time:r.game.time,format:r.game.format,move,
});
function worst(r:Result) {
  return r.moments.find(m=>m.loss>0 && m.played!==m.best)??
    Object.values(r.signals?.areas??{}).map(a=>a?.example).filter(a=>!!a).sort((a,b)=>b.loss-a.loss)[0];
}

export function respond(all:Result[],question:string,previous?:Context,ai?:Topic):Response {
  const q=question.toLowerCase().trim();
  const another=/another|one more|next example|different example/.test(q);
  const follow=another || /^(why|how so|what about|and |show me|give me an example|explain that|tell me more|how (can|do) i fix|as (white|black))/.test(q) && !patterns.some(([,re])=>re.test(q));
  const prev=follow?previous:undefined;
  const side=q.match(/\b(white|black)\b/)?.[1]??prev?.side;
  const format=q.match(/\b(blitz|bullet|rapid|daily|classical)\b/)?.[1]??prev?.format;
  const named=q.match(/\b(?:vs\.?|against)\s+@?([\w-]+)/)?.[1];
  const opponent=named && !/^(lower|higher|stronger|weaker|players?|the|a|my|white|black)\b/.test(named)?named:prev?.opponent;
  const number=Number(q.match(/\bmove\s*#?(\d+)\b/)?.[1])||prev?.number;
  const local=patterns.find(([,re])=>re.test(q))?.[0];
  let topic:Topic=local??(opponent || number?"game":prev?.topic??ai??(side||format?"practice":"other"));
  if(!intents.includes(topic)) topic="other";
  const offset=another && previous?.topic===topic?previous.offset+1:0;
  const context={topic,offset,side,format,opponent,number};
  const rows=all.filter(({game:g})=>g.standard && (!side||g.color.toLowerCase()===side)
    && (!format||g.format.toLowerCase()===format) && (!opponent||g.opponent.toLowerCase()===opponent));
  const scope=[rows.length+(rows.length===1?" game":" games"),side,format,opponent&&"vs "+opponent].filter(Boolean).join(" · ");
  function reply(text:string,advice?:string,examples:Example[]=[]):Response {
    const sample=examples[offset];
    if(sample?.move) {
      const moment=rows.find(r=>r.game.id===sample.id)?.moments.find(m=>m.number===sample.move?.number);
      if(moment?.missed && "mate_in" in moment.before) {
        const distance=Math.abs(moment.before.mate_in);
        const explanation="You missed a forced mate in "+distance+".";
        text=topic==="game"?explanation:text+" "+explanation;
        advice="Find the first check or threat, then calculate the reply before checking the line.";
      } else if(topic==="game" && moment){
        text=moment.played===moment.best?"Your move matched Stockfish’s first choice.":
          "Stockfish’s assessment was "+moment.label.replaceAll("_"," ")+".";
      }
    }
    return {text:offset&&!sample?"No more matching examples in this review.":text,advice,example:sample,context,scope,
      more:examples.length>offset+1};
  }
  const insufficient=(reason:string)=>reply("Insufficient evidence: "+reason);
  if(!rows.length) return insufficient("No reviewed games match those filters.");
  const p=buildProfile(rows);
  const samples=(group:Result[])=>group.map(r=>describe(r,worst(r)));
  if(number || topic==="game"){
    if(!opponent && !number) return insufficient("Include an opponent name or move number.");
    const examples=number?rows.flatMap(r=>r.moments.filter(m=>m.number===number).map(m=>describe(r,m))):samples(rows);
    if(!examples.length) return insufficient("That move is outside the saved highlights. Try a move listed in Game reviews.");
    return reply(number?"Here’s a recorded decision on move "+number+".":"Here’s a game against "+rows[0].game.opponent+".",
      "Replay the position before looking at the engine line.",examples);
  }
  if(topic==="lower"||topic==="higher"||topic==="loss"){
    const pool=topic==="loss"?rows:rows.filter(({game:g})=>g.rating && g.other &&
      (topic==="lower"?g.other<g.rating:g.other>g.rating));
    if(!pool.length) return insufficient("No matching games with both ratings available.");
    const lost=pool.filter(r=>r.game.result==="loss");
    if(!lost.length) return reply("There were no losses in this selection of "+pool.length+(pool.length===1?" game.":" games."));
    const issue=buildProfile(lost).focus[0];
    const label=(pool.length===1?" game":" games")+(topic==="loss"?"":" against "+topic+"-rated opponents");
    return reply("You lost "+lost.length+" of "+pool.length+label+". "+
      (issue?topics[issue.area][0]+" came up in "+issue.affected+" of those losses.":
        "There isn’t a repeated cause I can establish from those losses."),
      issue?topics[issue.area][1]:"Replay a loss and compare your choice with the engine’s.",
      issue?.examples??samples(lost));
  }
  if(topic==="style"){
    if(!p.style) return insufficient("I need at least three games and twenty positions with a choice.");
    const {label,choices,opportunities,example}=p.style;
    return reply(label+". In "+opportunities+" positions with both options, you chose "+choices.quiet+
      " quiet moves, "+choices.check+" checks and "+choices.capture+" other captures.",
      "Before your next quiet move, compare it with one forcing option.",example?[example]:[]);
  }
  if(topic==="clock"){
    if(!p.losses) return insufficient("No recorded losses in this selection.");
    return reply(p.timeouts+" of "+p.losses+" losses were on time. I only have the recorded outcome.",
      p.timeouts?topics.clock[1]:undefined,rows.filter(r=>r.game.timeout).map(r=>describe(r)));
  }
  if(topic==="conversion"){
    if(!p.leads) return insufficient("No recorded positions with at least 80% win chance before your move.");
    const dropped=rows.filter(r=>r.signals?.areas.lead && r.game.result!=="win");
    return reply("You won "+p.converted+" of "+p.leads+" games where your win chance reached 80% before your move.",
      dropped.length?topics.conversion[1]:undefined,dropped.map(r=>describe(r,r.signals?.areas.lead?.example)));
  }
  if(topic==="accuracy"||topic==="blunder"){
    const blunders=rows.reduce((n,r)=>n+r.blunders,0);
    const moves=rows.reduce((n,r)=>n+r.moves,0);
    const loss=rows.reduce((n,r)=>n+r.loss,0);
    return reply("Estimated accuracy was "+estimatedAccuracy({moves,loss})+" across "+moves+" moves, with "+blunders+" blunders.",
      blunders?"Find the strongest reply you overlooked before replaying the line.":undefined,
      rows.flatMap(r=>r.moments.filter(m=>topic==="blunder"?m.label==="blunder":m.loss>0).map(m=>describe(r,m))));
  }
  if(topic==="practice"){
    const first=p.focus[0];
    if(!first) return insufficient("No recurring practice priority yet. Try reviewing more games.");
    return reply((/\d{3,4}|rating|elo/.test(q)?"I can’t predict a rating. ":"")+"Start with "+topics[first.area][0]+
      ". This pattern appeared in "+first.affected+" of "+first.eligible+" relevant games.",topics[first.area][1],first.examples);
  }
  if(topic==="other") return insufficient("Ask about a reviewed opponent, opening, game phase, playing style or practice priority.");
  const area:Area|"trade"=topic;
  if(area==="trade" && !rows.some(r=>r.signals?.tracks_trades))
    return insufficient("Run a fresh analysis to measure immediate piece exchanges.");
  let selected=rows;
  let prefix="";
  if(area==="opening"){
    const groups=new Map<string,Result[]>();
    for(const r of rows){
      const key=r.game.opening;
      if(key && key!=="Unclassified" && r.signals?.areas.opening){
        if(!groups.has(key)) groups.set(key,[]);
        groups.get(key)!.push(r);
      }
    }
    const errors=(group:Result[])=>group.filter(r=>r.signals?.areas.opening?.errors).length;
    const top=[...groups].filter(([,g])=>g.length>=3 && errors(g)>=3).sort((a,b)=>errors(b[1])-errors(a[1]))[0];
    if(top){
      selected=top[1];
      prefix=top[0]+" had opening errors in "+errors(selected)+" of "+selected.length+" games. ";
    } else prefix="No named opening had errors in three separate games. ";
  }
  const entries=selected.flatMap(r=>{
    const stats=r.signals?.areas[area];
    return stats?[{r,stats}]:[];
  });
  const moves=entries.reduce((n,x)=>n+x.stats.moves,0);
  if(!moves && area==="trade") return reply("No immediate piece exchanges were recorded. I can’t judge a trading habit from that.");
  if(!moves) return insufficient("No matching decisions were recorded for this topic.");
  const errors=entries.reduce((n,x)=>n+x.stats.errors,0);
  const examples=entries.flatMap(({r,stats})=>stats.example?[describe(r,stats.example)]:[])
    .sort((a,b)=>b.move!.loss-a.move!.loss);
  const [name,exercise]=area==="trade"?["Immediate piece exchanges","Compare the position after the recapture with keeping the pieces on the board."]:topics[area];
  return reply(prefix+name+" — "+errors+(errors===1?" error in ":" errors in ")+moves+" decisions across "+entries.length+
    (entries.length===1?" game.":" games.")+(area==="trade"?" This counts non-pawn pieces taken and immediately recaptured. Frequency alone can’t tell us whether a trade was necessary.":""),errors?exercise:undefined,examples);
}
