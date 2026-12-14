// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot} from "react-dom/client";
import {expect,it,vi} from "vitest";
import {OpeningPanel} from "./OpeningPanel";
import {getRepertoire} from "./bulkActions";
import type {OpeningRow} from "./repertoire";
vi.mock("./bulkActions",()=>({getRepertoire:vi.fn()}));
vi.mock("../../components/analysis/LiveAnalysis",()=>({
  useLiveAnalysis:()=>({}),EngineLines:()=> <span>Engine options</span>
}));
vi.mock("../../components/newui/board/ChessBoard",()=>({
  ChessBoard:({fen,onMove}:{fen:string;onMove:(a:string,b:string)=>void})=>
    <button data-fen={fen} onClick={()=>onMove("d2","d4")}>Try d4</button>
}));
it("FR-08/FR-14 navigates a recorded opening, tries a variation, resets and changes side",async()=>{
  vi.stubGlobal("React",React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
  const host=document.createElement("div");
  const root=createRoot(host);
  const rows:OpeningRow[]=["White","Black"].map((color,i)=>({
    game:{id:String(i),time:i,standard:true,rated:true,variant:"chess",rating:1200,other:1200,timeout:false,opponent:"Test",opening:i?"Sicilian Defense":"Italian Game",format:"Rapid",color,result:"win"},
    moves:i?["e4","c5"]:["e4","e5","Nf3","Nc6","Bc4"],errors:[],count:0
  }));
  vi.mocked(getRepertoire).mockResolvedValue({rows,missing:0});
  const click=async(text:string)=>act(async()=>Array.from(host.querySelectorAll("button")).find(b=>b.textContent===text)!.click());
  const fen=()=>host.querySelector("[data-fen]")?.getAttribute("data-fen");
  try {
    await act(async()=>root.render(<OpeningPanel id="review" base="https://lichess.org/"/>));
    await click("Explore openings");
    expect(host.textContent).toContain("Italian Game");
    const start=fen();
    await click("Next move");
    expect(fen()).not.toBe(start);
    await click("Previous move");
    expect(fen()).toBe(start);
    await click("Try d4");
    expect(host.textContent).toContain("Your variation");
    await click("Reset board");
    expect(fen()).toBe(start);
    await click("Black");
    expect(host.textContent).toContain("Sicilian Defense");
    expect(rows[0].moves[0]).toBe("e4");
  } finally {await act(async()=>root.unmount());vi.unstubAllGlobals();}
});
