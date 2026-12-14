// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot} from "react-dom/client";
import {expect,it,vi} from "vitest";
import {PositionCoach} from "./PositionCoach";
import {trainMove,type Trial} from "../insights/bulkActions";
vi.mock("../insights/bulkActions",()=>({trainMove:vi.fn().mockResolvedValue({error:"local"})}));
it("FR-17 Original move examines the recorded move even after a different training move",async()=>{
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
  const host=document.createElement("div"),root=createRoot(host);
  const fen="rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2";
  const decision={fen,uci:"d8h4",recorded:"b8c6",result:{played:"Qh4#",best:"Qh4#"} as Trial};
  try{
    await act(async()=>root.render(<PositionCoach decision={decision} level="Beginner"/>));
    const button=Array.from(host.querySelectorAll("button")).find(b=>b.textContent==="Original move");
    await act(async()=>button!.click());
    expect(trainMove).toHaveBeenCalledWith(fen,"b8c6");
  }finally{await act(async()=>root.unmount());vi.unstubAllGlobals();}
});
