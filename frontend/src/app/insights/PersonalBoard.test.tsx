// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot} from "react-dom/client";
import {expect,it,vi} from "vitest";
import {PersonalBoard} from "./PersonalBoard";
import {answer,type Verified} from "./personal";
vi.mock("../../components/newui/board/ChessBoard",()=>({
  ChessBoard:({onMove,showBestMoveArrow,viewOnly}:{onMove:(a:string,b:string)=>void;showBestMoveArrow:boolean;viewOnly:boolean})=>
    <div>{showBestMoveArrow?"arrow":""}<button disabled={viewOnly} onClick={()=>onMove("d8","h4")}>Mate</button>
    <button disabled={viewOnly} onClick={()=>onMove("b8","c6")}>Wrong</button>
    <button disabled={viewOnly} onClick={()=>onMove("h5","f6")}>Check</button>
    <button disabled={viewOnly} onClick={()=>onMove("h6","h7")}>Finish</button></div>
}));
vi.mock("../../components/puzzles/PuzzleReview",()=>({PuzzleReview:()=> <div>Review board</div>}));
vi.mock("./bulkActions",()=>({puzzleMove:async (_id:string,_key:string,history:string[],action:string,level:number)=>answer(_key==="multi"?multi:puzzle,history,action,level)}));
const puzzle={key:"test",fen:"rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2",
  game:{color:"Black",opponent:"other"},played:"Nc6",number:2,line:["d8h4"],solution:"2...Qh4#",
  hints:[["Queen","Start from d8","Play Qh4#"]],themes:["mate_in_n"],depth:22,difficulty:"easy"} as Verified;
it("FR-13 retries mistakes, shows an arrow only on the final hint and unlocks analysis",async()=>{
  vi.stubGlobal("React",React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
  const host=document.createElement("div");
  const root=createRoot(host);
  const click=async(text:string)=>act(async()=>Array.from(host.querySelectorAll("button")).find(b=>b.textContent?.includes(text))!.click());
  const finish=vi.fn();
  try {
    await act(async()=>root.render(<PersonalBoard id="test" puzzle={puzzle} finish={finish} next={()=>{}}/>));
    expect(host.textContent).not.toContain("Qh4");
    await click("Wrong");
    expect(host.textContent).toContain("Try again");
    await click("Hint");await click("Hint");
    expect(host.textContent).not.toContain("arrow");
    await click("Hint");
    expect(host.textContent).toContain("arrow");
    await click("Mate");
    expect(finish).toHaveBeenCalledWith(false);
    expect(host.textContent).toContain("2...Qh4#");
    await click("Analyze");
    expect(host.textContent).toContain("Review board");
  } finally {await act(async()=>root.unmount());vi.unstubAllGlobals();}
});

const multi={...puzzle,key:"multi",fen:"r1b1rqk1/pp3p1p/2n1p1pQ/3p3N/3P4/2PB4/P4PPP/R4RK1 w - - 3 18",
  line:["h5f6","g8h8","h6h7"],solution:"18. Nf6+ Kh8 19. Qxh7#",
  game:{...puzzle.game,color:"White"}};
it("FR-13 keeps history read-only and resumes after the automatic reply",async()=>{
  vi.stubGlobal("React",React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
  const host=document.createElement("div");
  const root=createRoot(host);
  const click=async(text:string)=>act(async()=>Array.from(host.querySelectorAll("button")).find(b=>b.textContent===text)!.click());
  const finish=vi.fn();
  try {
    await act(async()=>root.render(<PersonalBoard id="test" puzzle={multi} finish={finish} next={()=>{}}/>));
    await click("Check");
    expect(host.textContent).toContain("Stockfish has replied");
    await click("Previous");
    await click("Finish");
    expect(finish).not.toHaveBeenCalled();
    await click("Latest position");
    await click("Finish");
    expect(finish).toHaveBeenCalledWith(true);
  } finally {await act(async()=>root.unmount());vi.unstubAllGlobals();}
});
