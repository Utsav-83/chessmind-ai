import type {Result} from "./batch";
import type {Game} from "./historyData";

export type Candidate={fen:string;played:string;number:number;chance:number;only:boolean;missed:boolean;loss:number};
export type Verified={
  key:string;fen:string;played:string;number:number;themes:string[];difficulty:string;depth:number;
  explanation?:string;line:string[];solution:string;hints:string[][];game:Game;
};
export type PersonalPuzzle=Omit<Verified,"explanation"|"line"|"solution"|"hints"|"played"|"themes">;
export type Deck={progress?:Progress;puzzles:PersonalPuzzle[];checked:number;total:number;legacy:boolean;error?:string};
export function queue(rows:Result[]) {
  const seen=new Set<string>();
  const rank=(c:Candidate)=>Number(c.missed)*4+Number(c.chance>=70)*2+Number(c.only);
  return rows.flatMap(({game,candidates})=>(candidates??[]).map(c=>({...c,game})))
    .sort((a,b)=>rank(b)-rank(a)||b.loss-a.loss)
    .filter(c=>{
      const key=c.fen.split(" ").slice(0,4).join(" ");
      if(seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export type Progress=Record<string,{streak:number;due:number}>;
export function record(progress:Progress,key:string,won:boolean,now:number):Progress {
  const streak=won?(progress[key]?.streak??0)+1:0;
  const delay=won?[1,3,7,14][Math.min(3,streak-1)]*86400000:600000;
  return {...progress,[key]:{streak,due:now+delay}};
}
export function nextPuzzle(puzzles:PersonalPuzzle[],progress:Progress,now:number) {
  return puzzles.find(p=>progress[p.key]?.due<=now)??puzzles.find(p=>!progress[p.key]);
}

export type PrivateDeck=Omit<Deck,"puzzles">&{puzzles:Verified[]};
export function publicDeck(deck:PrivateDeck):Deck {
  return {...deck,puzzles:deck.puzzles.map(({key,fen,number,difficulty,depth,game})=>
    ({key,fen,number,difficulty,depth,game}))};
}

export function answer(p:Verified,history:string[],action:string,level=0) {
  const i=history.length;
  if(i%2 || i>=p.line.length || history.some((m,j)=>m!==p.line[j])) return {kind:"wrong"} as const;
  if(action==="hint" && Number.isInteger(level) && level>=1 && level<=3) {
    const hint={kind:"hint",text:p.hints[i/2][level-1]} as const;
    return level===3?{...hint,arrow:p.line[i]}:hint;
  }
  if(action!=="show" && action!==p.line[i]) return {kind:"wrong"} as const;
  if(action!=="show" && i+1<p.line.length) return {kind:"continue",reply:p.line[i+1]} as const;
  return {kind:"done",solution:p.solution,explanation:p.explanation,line:p.line,played:p.played,themes:p.themes} as const;
}
