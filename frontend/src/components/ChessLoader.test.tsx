// @vitest-environment jsdom
import React, {act} from "react";
import {createRoot} from "react-dom/client";
import {it,expect,vi} from "vitest";
import {ChessLoader} from "./ChessLoader";

it("FR-14 shows a knight for unknown waits and rotates facts only on long tasks",()=>{
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
  vi.useFakeTimers();
  const host=document.createElement("div");
  const root=createRoot(host);
  try {
    act(()=>root.render(<ChessLoader label="Reading games"/>));
    expect(host.textContent).toContain("♞");
    expect(host.textContent).not.toContain("%");
    expect(host.querySelector("aside")).toBeNull();
    act(()=>{vi.advanceTimersByTime(2000);});
    const first=host.querySelector("aside")!.textContent;
    act(()=>{vi.advanceTimersByTime(8000);});
    expect(host.querySelector("aside")!.textContent).not.toBe(first);
    act(()=>root.render(<ChessLoader label="Reading games" completed={6} total={25}/>));
    expect(host.textContent).toContain("24%");
    act(()=>root.render(<ChessLoader label="Reading games" completed={999} total={1000}/>));
    expect(host.textContent).toContain("99%");
    act(()=>root.render(<ChessLoader label="Reading games" completed={0} total={0}/>));
    expect(host.textContent).not.toContain("%");
    act(()=>root.render(null));
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    act(()=>root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
