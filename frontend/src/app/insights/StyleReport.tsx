import {Crosshair, ScanSearch} from "lucide-react";
import type {Profile} from "./profile";

export const topics={
  opening:["Opening","Replay the first ten moves. Before moving, check whether your opponent can win material."],
  middle:["Middlegame","Pause at the example. List your opponent’s checks and captures before comparing two candidate moves."],
  end:["Endgame","Replay the ending from the move shown. Compare your king’s activity and the fastest pawn races."],
  tactics:["Tactical chances","Try to find the forcing line without moving the pieces. Start with checks, then captures."],
  defense:["Defending under pressure","Name the immediate threat first. Compare a defensive move with a counterattack."],
  lead:["Protecting an advantage","Before committing, find the strongest reply to your move. Compare it with the engine line."],
  conversion:["Converting winning positions","Replay each game from the first clear lead. Check when the advantage disappeared and whether time was a factor."],
  clock:["Time management","Play ten games with increment. Check your remaining time at moves 10 and 20 and track losses on time."],
};

function GameEvidence({item,base}:{item:Profile["focus"][number]["examples"][number];base:string}) {
  const {move}=item;
  return <div className="pi-turn">
    <a className="pi-link" href={base+item.id} target="_blank" rel="noopener noreferrer">vs {item.opponent} ↗</a>
    <small>{item.side} · {item.format} · {new Date(item.time).toISOString().slice(0,10)}</small>
    {move && <>
      <p>Move {move.number} · {move.played}. {move.best===move.played?"Stockfish agrees.":"Stockfish preferred "+move.best+"."}
        {move.loss>0 && " Win chance dropped "+move.loss.toFixed(1)+" points."}</p>
      <small>Stockfish line · {move.line}</small>
    </>}
  </div>;
}

export function StyleReport({profile,base}:{profile:Profile;base:string}) {
  const {style,metrics,focus,games}=profile;
  if (!games) return <p>Run a new analysis to measure playing style in this report.</p>;
  const rate=(n:number,total:number)=>Math.round(100*n/total)+"%";
  const styles=style && [
    {name:"Quiet moves",count:style.choices.quiet},
    {name:"Captures",count:style.choices.capture},
    {name:"Checks",count:style.choices.check},
  ];
  return <div className="pi-profile">
    <div className="pi-row"><h3>Playing style & weaknesses</h3>
      <small>Based on {games} completed {games===1?"game":"games"} · Your moves only</small></div>
    <div className="pi-two">
      <section>
        <em className="pi-cap"><ScanSearch size={16}/> Playing style</em>
        {style && styles ? <>
          <h3>{style.label}</h3>
          <small>{style.confidence}% confidence · {style.games} games with a choice</small>
          <p>In {style.opportunities} positions, you could play a check or capture, or choose a quieter move.</p>
          {styles.map(s=><div className="pi-choice" key={s.name}>
            <div className="pi-row"><span>{s.name}</span><b>{s.count} · {rate(s.count,style.opportunities)}</b></div>
            <div><span style={{width:rate(s.count,style.opportunities)}}/></div>
          </div>)}
          {style.example && <details><summary>See a move from your games</summary>
            <GameEvidence base={base} item={style.example}/></details>}
        </>:<p>Collecting evidence. A style label needs at least three games and 20 positions with both quiet and forcing options.</p>}
        {profile.openings.map(o=><p key={o.side}>As {o.side}, your most common first move was <b>{o.move}</b> ({o.count} of {o.games} games).</p>)}
      </section>
      <section>
        <em className="pi-cap"><Crosshair size={16}/> Practice priorities</em>
        {!focus.length && <p>No recurring weakness established yet. A pattern must appear in at least three different games.</p>}
        {focus.map((issue,i)=><details key={issue.area}>
          <summary>{i+1}. {topics[issue.area][0]}
            <small>{issue.affected} of {issue.eligible} {issue.area==="clock"?"losses on time":issue.area==="conversion"?"leads ended without a win":"games with an error here"} · {issue.confidence}% confidence</small>
          </summary>
          <p>{topics[issue.area][1]}</p>
          {issue.examples.map(ex=><GameEvidence key={ex.id} item={ex} base={base}/>)}
        </details>)}
        <p>{profile.leads ? "You won "+profile.converted+" of "+profile.leads+" games where your win chance reached 80% before your move." : "No clear leads measured yet."}</p>
        {!!profile.losses && <p>Lost on time in {profile.timeouts} of {profile.losses} losses.</p>}
      </section>
    </div>
    <section>
      <div className="pi-row"><b>Where mistakes happen</b><small>Errors include mistakes, blunders and missed mates</small></div>
      {metrics.map(m=><div className="pi-line" key={m.area}>
        <span>{topics[m.area][0]}<small>{m.eligible} {m.eligible===1?"game":"games"} · {m.confidence}% confidence</small></span>
        <span>{m.moves ? rate(m.errors,m.moves)+" errors":"No evidence"}
          {!!m.moves && <small>{m.errors} of {m.moves} moves</small>}</span>
      </div>)}
      <details><summary>How to read this report</summary>
        <p>Only your moves count. Checks include checking captures. We exclude moves made in check and positions without a choice between a quiet move and a check or capture. Quiet moves first means at least two thirds were quiet. Checks and captures first means at least half were checks or captures. Otherwise the approach is mixed.</p>
        <p>The opening covers moves 1–10. Endgames start at 20 or fewer total points of non-pawn material. Other moves are middlegame moves. Tactical chances include forced mates and positions where the second engine choice costs at least 20 points of win chance. Defense covers a 10–35% chance to win. A clear lead starts at 80%. These situations can overlap.</p>
        <p>Confidence measures sample size, using the game count divided by that count plus five. Priorities use games with an error, require at least three games, and give recent games more weight. Errors must affect at least 5% of relevant moves, or 20% of losses or leads for outcome patterns. One result alone cannot establish a weakness.</p>
      </details>
    </section>
  </div>;
}
