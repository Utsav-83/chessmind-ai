// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot} from "react-dom/client";
import {expect,it,vi} from "vitest";
import {MoveTutor} from "./MoveTutor";
import {askMove} from "../../app/insights/bulkActions";
vi.mock("../../app/insights/bulkActions",()=>({askMove:vi.fn()}));

it("FR-07/FR-17 sends only on demand, resets for a new move and shows a safe fallback",async()=>{
  vi.stubGlobal("React",React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
  const host=document.body.appendChild(document.createElement("div"));
  const root=createRoot(host);
  const move={fen_before:"start",fen_after:"next",ply:1,san:"e4",uci:"e2e4"};
  const render=async(n:number)=>act(async()=>root.render(<MoveTutor move={{...move,ply:n}}/>));
  try{
    await render(1);
    expect(askMove).not.toHaveBeenCalled();
    vi.mocked(askMove).mockResolvedValueOnce({answer:"Verified advice",ai:false,reason:"Rate limit reached."});
    await act(async()=>host.querySelector("button")!.click());
    expect(askMove).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain("Verified advice");
    expect(host.textContent).toContain("Rate limit reached.");
    await render(2);
    expect(host.textContent).not.toContain("Verified advice");
  }finally{await act(async()=>root.unmount());host.remove();vi.unstubAllGlobals();}
});
