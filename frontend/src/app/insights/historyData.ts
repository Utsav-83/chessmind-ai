type Side = {user?:{id?:string;name?:string};username?:string;result?:string;rating?:number};
export type SourceGame = {
  id?:string; url?:string; rated?:boolean; variant?:string; rules?:string;
  createdAt?:number; end_time?:number; time_class?:string; speed?:string;
  players?:{white?:Side; black?:Side}; white?:Side; black?:Side;
  winner?:string; status?:string; opening?:{name?:string}; eco?:string; pgn?:string; moves?:string;
};
const handle = (s?:Side) => s?.username || s?.user?.name || s?.user?.id || "";
function chessOpening(game:SourceGame) {
  const url = game.eco || game.pgn?.match(/\[ECOUrl "([^"]+)"/)?.[1];
  return url?.split("/openings/")[1]?.split(/\.\.|-\d+\./)[0].replaceAll("-"," ")
    || game.pgn?.match(/\[ECO "([^"]+)"/)?.[1];
}

export function normalize(game:SourceGame, name:string, lichess:boolean) {
  const sides = lichess ? game.players : game;
  if (!sides || ["started","created","aborted"].includes(game.status || "")) return;
  if (game.status==="noStart" && !game.winner) return;
  const white = handle(sides.white).toLowerCase() === name;
  const me = white ? sides.white : sides.black;
  const opponent = white ? sides.black : sides.white;
  if (!me || handle(me).toLowerCase() !== name) return;
  const side = white ? "white" : "black";
  const won = lichess ? game.winner === side : me.result === "win";
  const lost = lichess ? !!game.winner && !won : opponent?.result === "win";
  const time = lichess ? game.createdAt : Number(game.end_time)*1000;
  const id = lichess ? game.id : game.url?.match(/^https:\/\/www\.chess\.com\/game\/((?:live|daily)\/[\w-]+)$/)?.[1];
  if (!time || !Number.isFinite(time) || !id || (lichess && !/^[a-zA-Z0-9]{8}$/.test(id))) return;
  const format = (lichess ? game.speed : game.time_class) || "unknown";
  const variant = game.status==="noStart" ? "Forfeit before play" : (lichess ? game.variant : game.rules) || "unknown";
  return {
    id, time, standard:variant === (lichess ? "standard" : "chess"), variant,
    rated:!!game.rated, rating:me.rating, other:opponent?.rating,
    opponent:handle(opponent) || "Guest", color:white ? "White" : "Black",
    result:won ? "win" : lost ? "loss" : "draw",
    timeout:lost && (lichess ? game.status === "outoftime" : me.result === "timeout"),
    format:format[0].toUpperCase()+format.slice(1),
    ...(lichess && game.opening?.name?{openingName:game.opening.name}:{}),
    opening:(lichess ? game.opening?.name?.split(":")[0] : chessOpening(game)) || "Unclassified",
  };
}
export type Game = NonNullable<ReturnType<typeof normalize>>;
export function group(games:Game[], field:"format"|"color"|"opening"|"variant") {
  const rows = new Map<string,Game[]>();
  for (const game of games) {
    if (!rows.has(game[field])) rows.set(game[field],[]);
    rows.get(game[field])!.push(game);
  }
  return [...rows].sort((a,b)=>b[1].length-a[1].length);
}
export function record(games:Game[]) {
  const wins = games.filter(g=>g.result==="win").length;
  const losses = games.filter(g=>g.result==="loss").length;
  const draws = games.length-wins-losses;
  return {wins,losses,draws,rate:Math.round(100*wins/(games.length||1)),
    score:Math.round(100*(wins+draws/2)/(games.length||1))};
}
export function advice(games:Game[]) {
  const tips:string[]=[];
  const losses=games.filter(g=>g.result==="loss");
  const clock=losses.filter(g=>g.timeout).length;
  if (clock>=3 && clock>=losses.length/5)
    tips.push(clock+" of "+losses.length+" losses ended on time. Play ten games with increment and note when you first fall below a minute.");
  const colors=group(games,"color").filter(([,g])=>g.length>=10).sort((a,b)=>record(a[1]).score-record(b[1]).score);
  if (colors.length===2) {
    const gap=record(colors[1][1]).score-record(colors[0][1]).score;
    if (gap>=5) tips.push("Your score as "+colors[0][0]+" is "+gap+" points lower than as "+colors[1][0]+". Replay three losses as "+colors[0][0]+" and choose a different plan before checking the engine.");
  }
  const formats=group(games,"format").filter(([,g])=>g.length>=20)
    .map(([format,g])=>({format,...record(g)})).sort((a,b)=>a.score-b.score);
  if (formats.length>=2) {
    const best=formats[formats.length-1], worst=formats[0];
    if (best.score-worst.score>=5)
      tips.push("Your "+best.format+" score is "+best.score+"% versus "+worst.score+"% in "+worst.format+". Review three "+worst.format+" losses and replay the critical decisions without a clock.");
  }
  const weak=group(games.filter(g=>g.opening!=="Unclassified"),"opening")
    .filter(([,g])=>g.length>=10).map(([name,g])=>({name,n:g.length,...record(g)}))
    .sort((a,b)=>a.score-b.score)[0];
  if (weak && weak.score<50)
    tips.push("In the "+weak.name+" you scored "+weak.score+"% across "+weak.n+" games. Find the first move where two losses took different paths. Practice both positions before playing again.");
  if (games.length>=40) {
    const now=record(games.slice(0,20)).score, before=record(games.slice(20,40)).score;
    tips.push("You scored "+now+"% in your last 20 games versus "+before+"% in the previous 20. "+
      (now<before?"Review two recent losses before your next session.":"Save two successful plans from recent games and try to repeat them."));
  }
  if (!tips.length) tips.push(games.length<10?"Play at least ten games in one format before drawing conclusions.":"Compare a win and a loss in your most frequent opening. Write down where your plans differed.");
  return tips;
}
