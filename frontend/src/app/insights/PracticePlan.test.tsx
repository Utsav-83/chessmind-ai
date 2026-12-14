// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot} from "react-dom/client";
import {expect,it,vi} from "vitest";
import {PracticePlan} from "./PracticePlan";
import {coachPlan} from "./bulkActions";
import type {Profile} from "./profile";
vi.mock("./bulkActions",()=>({coachPlan:vi.fn(async()=>null)}));

it("FR-15/FR-16 keeps a seven-day plan usable without AI and saves progress for this review",async()=>{
  vi.stubGlobal("React",React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
  const host=document.body.appendChild(document.createElement("div"));
  const root=createRoot(host);
  const profile={games:12,focus:[{area:"tactics",affected:4,eligible:8,examples:[{
    id:"123",opponent:"Tester",side:"White",time:0,format:"rapid",
    move:{number:22,played:"Bg6",best:"Bh7+",line:"22. Bh7+",loss:70}
  }]}]} as Profile;
  const render=async(id:string)=>act(async()=>root.render(<PracticePlan provider="NVIDIA" key={id} id={id} profile={profile} base="https://lichess.org/"/>));
  try {
    await render("one");
    expect(host.textContent).toContain("Tactical chances");
    expect(host.textContent).toContain("Move 22");
    expect(host.querySelectorAll("input")).toHaveLength(7);
    expect(host.textContent).toContain("to NVIDIA");
    expect(coachPlan).not.toHaveBeenCalled();
    await act(async()=>host.querySelector("button")!.click());
    expect(host.textContent).toContain("AI unavailable");
    await act(async()=>host.querySelector("input")!.click());
    expect(host.textContent).toContain("1 of 7");
    await render("two");
    expect(host.textContent).toContain("0 of 7");
    vi.mocked(coachPlan).mockResolvedValueOnce(Array.from({length:7},()=>({area:"tactics" as const,exercise:"recall" as const})));
    await act(async()=>host.querySelector("button")!.click());
    expect(host.textContent).toContain("AI schedule");
    expect(host.textContent).toContain("Cover your notes");
    await render("one");
    expect(host.textContent).toContain("1 of 7");
  } finally {
    await act(async()=>root.unmount());
    host.remove();
    sessionStorage.clear();
    vi.unstubAllGlobals();
  }
});
