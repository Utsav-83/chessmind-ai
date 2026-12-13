// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot} from "react-dom/client";
import {expect,it,vi} from "vitest";
import {ProgressPanel} from "./ProgressPanel";
import {changeGoal,progressReport} from "./bulkActions";
import {emptyTraining} from "./progress";
vi.mock("./bulkActions",()=>({changeGoal:vi.fn(async()=>true),progressReport:vi.fn()}));
it("FR-16 shows saved progress with a format selector, honest small samples and a configurable weekly goal",async()=>{
  vi.stubGlobal("React",React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
  const host=document.createElement("div");
  const root=createRoot(host);
  const games=["Blitz","Blitz","Rapid"].map((format,i)=>({format,time:i+1,id:String(i),moves:20,loss:10,result:"win",
    blunders:0,rating:1400+i,areas:Array.from({length:6},()=>[5,0])}));
  vi.mocked(progressReport).mockResolvedValue({games,training:emptyTraining(),reviews:[]});
  try {
    await act(async()=>root.render(<ProgressPanel id="test"/>));
    const format=host.querySelector<HTMLSelectElement>('[aria-label="Progress time control"]')!;
    expect(host.textContent).toContain("No practice recorded yet");
    expect(format.value).toBe("Blitz");
    expect(host.textContent).toContain("1401");
    await act(async()=>{format.value="Rapid";format.dispatchEvent(new Event("change",{bubbles:true}));});
    expect(host.textContent).toContain("1402");
    expect(host.textContent).toContain("one more game");
    const goal=host.querySelector<HTMLSelectElement>('[aria-label="Weekly training goal"]')!;
    await act(async()=>{goal.value="5";goal.dispatchEvent(new Event("change",{bubbles:true}));});
    expect(changeGoal).toHaveBeenCalledWith("test",5);
    expect(host.textContent).toContain("0 of 5 days");
  } finally {await act(async()=>root.unmount());vi.unstubAllGlobals();}
});
