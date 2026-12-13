// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot} from "react-dom/client";
import {expect,it,vi} from "vitest";
import {BulkPanel} from "./BulkPanel";
import {startBatch} from "./bulkActions";
vi.mock("./bulkActions",()=>({startBatch:vi.fn(async()=>({error:"Engine unavailable"})),controlBatch:vi.fn()}));
it("FR-04 starts with 25 and submits a custom number only on demand",async()=>{
  vi.stubGlobal("React",React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
  const host=document.body.appendChild(document.createElement("div"));
  const root=createRoot(host);
  try {
    await act(async()=>root.render(<BulkPanel platform="lichess" username="tester"/>));
    const input=host.querySelector<HTMLInputElement>('input[type="number"]')!;
    expect(input.value).toBe("25");
    await act(async()=>{
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(input,"7");
      input.dispatchEvent(new Event("input",{bubbles:true}));
    });
    expect(startBatch).not.toHaveBeenCalled();
    await act(async()=>host.querySelector<HTMLButtonElement>('button[type="submit"]')!.click());
    expect(startBatch).toHaveBeenCalledWith("lichess","tester",expect.objectContaining({count:7}));
    expect(host.textContent).toContain("Engine unavailable");
  } finally {
    await act(async()=>root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
