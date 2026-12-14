import type {components} from "../../api/schema";
import {sanFromUci,summarise,accuracyEstimate} from "./AnalysisReport";
type Position=components["schemas"]["PositionAnalysis"];
export function describe(p:Position){
  const parts=p.fen.split(" ");
  const move=sanFromUci(p.fen,p.played_move);
  const best=sanFromUci(p.fen,p.best_move);
  const loss=(p.eval_loss??0).toFixed(1);
  return "Move "+parts[5]+" · "+(parts[1]==="w"?"White":"Black")+" "+move+
    (p.played_move===p.best_move?" matched Stockfish’s first choice.":(Number(loss)>0?" lost "+loss+" win-chance points.":" kept a similar win chance.")+" Stockfish preferred "+best+".")+
    (p.pv?.length?" Best line: "+p.pv.slice(0,5).join(" "):"");
}
export function respond(data:Position[],question:string,ply:number):{text:string;ply?:number}{
  const q=question.toLowerCase();
  const moves=data.filter(p=>p.played_move);
  const side=q.match(/\b(white|black)\b/)?.[1];
  const rows=moves.filter(p=>!side||p.fen.split(" ")[1]===side[0]).sort((a,b)=>(b.eval_loss??0)-(a.eval_loss??0));
  if(/accuracy/.test(q)){
    const a=summarise(data);
    const explain=(color:string,loss:number)=>color+" "+accuracyEstimate(loss)+" ("+loss+" win-chance points lost per move)";
    return {text:[explain("White",a.meanLossWhite),explain("Black",a.meanLossBlack)].join(" · ")+". This estimate uses average loss, so a few large errors can matter more than many small ones."};
  }
  const n=q.match(/move\s*(\d+)/)?.[1];
  const token=question.match(/(?:^|\s)([KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?|O-O(?:-O)?)(?=[?!.,\s]|$)/)?.[1];
  if(n||token){
    const found=rows.filter(r=>(!n||r.fen.split(" ")[5]===n)&&(!token||sanFromUci(r.fen,r.played_move).replace(/[+#]$/,"")===token.replace(/[+#]$/,""))).sort((a,b)=>a.ply-b.ply);
    if(!found.length)return {text:"I can’t find that move in this game. Check the move number and color."};
    return {text:found.slice(0,2).map(describe).join(" "),ply:found[0].ply};
  }
  const p=rows.find(r=>r.ply===ply);
  if(/this move|selected|instead|best move|why was that|explain that/.test(q)&&p)return {text:describe(p),ply:p.ply};
  if(/blunder|mistake|inaccura|worst|biggest|improve|accuracy|summary|lost|swing/.test(q)){
    const counts=["blunder","mistake","inaccuracy"].map(label=>{
      const count=rows.filter(p=>p.label===label).length;
      return count+" "+(count===1?label:label==="inaccuracy"?"inaccuracies":label+"s");
    });
    const worst=rows[0];
    return {text:(side??"Both sides")+" · "+counts.join(", ")+". A mistake costs at least 10 win-chance points and a blunder costs 20."+
      (worst?.fen&&(worst.eval_loss??0)>0?" Biggest loss: "+describe(worst):""),ply:worst?.ply};
  }
  return {text:"Missing: I can’t establish that from this report. Ask about a move, the biggest swing, or mistakes by White or Black."};
}
