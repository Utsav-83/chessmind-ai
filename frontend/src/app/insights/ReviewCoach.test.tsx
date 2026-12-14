// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot} from "react-dom/client";
import {expect,it,vi} from "vitest";
import {ReviewCoach} from "./ReviewCoach";
import {askReview} from "./bulkActions";
vi.mock("./bulkActions",()=>({askReview:vi.fn()}));

it("FR-17 retries the question, shows the game source and clears chat when switching reviews",async()=>{
  vi.stubGlobal("React",React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
  const host=document.createElement("div");
  const root=createRoot(host);
  const render=async(id:string)=>act(async()=>root.render(<ReviewCoach key={id} id={id} username="tester" base="https://lichess.org/" provider="NVIDIA" count={25}/>));
  const click=async(text:string)=>act(async()=>Array.from(host.querySelectorAll("button")).find(b=>b.textContent===text)!.click());
  const api=vi.mocked(askReview);
  api.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({
    text:"Tactical chances",scope:"25 games",mode:"local",context:{topic:"practice",offset:0},more:false,
    example:{id:"abcd1234",opponent:"other",time:0,format:"Rapid",side:"Black"}
  });
  try {
    await render("one");
    await click("What should I practise?");
    expect(host.querySelector('[role="alert"]')).toBeTruthy();
    await click("Retry");
    expect(api).toHaveBeenCalledTimes(2);
    expect(api.mock.calls[0]).toEqual(api.mock.calls[1]);
    expect(host.querySelector("a")?.href).toBe("https://lichess.org/abcd1234");
    expect(host.textContent).toContain("Tactical chances");
    expect(host.textContent).toContain("to NVIDIA");
    expect(api.mock.calls[0][3]).toBe(false);
    await act(async()=>host.querySelector<HTMLInputElement>("input[type=checkbox]")!.click());
    api.mockResolvedValueOnce({text:"Local advice",scope:"25 games",mode:"fallback",reason:"Rate limit reached.",
      context:{topic:"practice",offset:0},more:false});
    await click("What should I practise?");
    expect(api.mock.calls.at(-1)?.[3]).toBe(true);
    expect(host.textContent).toContain("Rate limit reached.");
    await render("two");
    expect(host.textContent).not.toContain("Tactical chances");
  } finally {await act(async()=>root.unmount());vi.unstubAllGlobals();}
});
