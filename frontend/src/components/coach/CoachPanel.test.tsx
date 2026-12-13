// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { CoachPanel } from "./CoachPanel";

vi.mock("../../mocks/config",()=>({mockedDomains:[]}));
const success='data: {"type":"delta","content":"Yes"}\n\ndata: {"type":"done","payload":{"answer":"Yes","references":[]}}\n\ndata: [DONE]\n\n';

it.each([
  [success,""],
  ['data: {"type":"delta","content":"Yes"}\r\n\r\ndata: [DONE]\r\n\r\n',""],
  ['event: error\ndata: {"message":"Busy"}\n\n',"Busy"],
  ['data: {"type":"error","message":"Too many requests"}\n\n',"Too many requests"],
  ['data: malformed\n\n',"invalid"],
  ['data: {"type":"delta","content":"partial"}\n\n',"interrupted"],
])("FR-17 handles stream %s without silent resubmission",async(stream,error)=>{
  const fetcher=vi.fn().mockResolvedValueOnce(new Response(stream)).mockResolvedValueOnce(new Response(success));
  vi.stubGlobal("fetch",fetcher);
  vi.stubGlobal("React",React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
  const host=document.createElement("div");
  document.body.append(host);
  const root=createRoot(host);
  try {
    await act(async()=>root.render(<CoachPanel gameId="example" onSelectPly={()=>{}}/>));
    const input=host.querySelector("input")!;
    await act(async()=>{
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(input,"Why?");
      input.dispatchEvent(new Event("input",{bubbles:true}));
    });
    await act(async()=>host.querySelector("button")!.click());
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][1]).toMatchObject({credentials:"include",method:"POST"});
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({game_id:"example",message:"Why?",stream:true});
    if (error) {
      expect(host.querySelector('[role="alert"]')?.textContent).toMatch(new RegExp(error,"i"));
      const retry=Array.from(host.querySelectorAll("button")).find(b=>b.textContent==="Retry")!;
      await act(async()=>retry.click());
      expect(fetcher).toHaveBeenCalledTimes(2);
      expect(fetcher.mock.calls[1][1].body).toBe(fetcher.mock.calls[0][1].body);
    }
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(host.querySelectorAll("article")).toHaveLength(2);
    expect(host.querySelector(".animate-pulse")).toBeNull();
    expect(host.textContent).toContain("Yes");
  } finally {
    await act(async()=>root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
