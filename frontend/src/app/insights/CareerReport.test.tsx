// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { Career } from "./Career";
import { historyPage } from "./search";
import { normalize } from "./historyData";

vi.mock("./search",()=>({historyPage:vi.fn()}));

it("FR-14/FR-15 resumes a failed month, counts games once and filters the finished report",async()=>{
  vi.stubGlobal("React",React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
  const game=normalize({white:{username:"tester",result:"win"},black:{username:"other",result:"resigned"},
    url:"https://www.chess.com/game/live/123",rules:"chess",time_class:"rapid",end_time:1700000000},"tester",false)!;
  vi.mocked(historyPage)
    .mockResolvedValueOnce({games:[],next:["2024/02","2024/01"],skipped:0})
    .mockResolvedValueOnce({games:[game],next:[],skipped:0})
    .mockResolvedValueOnce({error:"Interrupted"})
    .mockResolvedValueOnce({games:[game,{...game,color:"Black",id:"live/456",time:Date.UTC(2021,5,4)}],next:[],skipped:0});
  const host=document.createElement("div");
  const root=createRoot(host);
  const click=async (label:string)=>act(async()=>{
    Array.from(host.querySelectorAll("button")).find(b=>b.textContent===label)!.click();
  });
  try {
    await act(async()=>root.render(<Career player={{platform:"chess_com",username:"tester",ratings:[],partial:false,checked:0}}/>));
    await click("Load career statistics");
    expect(host.textContent).toContain("Interrupted");
    expect(host.textContent).not.toContain("Your next steps");
    await click("Resume");
    expect(historyPage).toHaveBeenLastCalledWith("chess_com","tester","2024/01");
    expect(host.textContent).toContain("Game history · 2");
    expect(host.textContent).toContain("Your next steps");
    const color=host.querySelector<HTMLSelectElement>('[aria-label="Career color"]')!;
    await act(async()=>{color.value="Black"; color.dispatchEvent(new Event("change",{bubbles:true}));});
    expect(host.querySelector("a")?.href).toBe("https://www.chess.com/game/live/456");
    expect(host.querySelectorAll("a")).toHaveLength(1);
    expect(host.textContent).toContain("2021-06-04 · Rated and casual");
    expect(sessionStorage.getItem("chessmind.publicReports.v1")).toContain("live/456");
    await act(async()=>root.render(null));
    await act(async()=>root.render(<Career player={{platform:"chess_com",username:"tester",ratings:[],partial:false,checked:0}}/>));
    expect(host.textContent).toContain("Game history · 2");
    await act(async()=>root.render(<Career key="other" player={{platform:"lichess",username:"tester",ratings:[],partial:false,checked:0}}/>));
    expect(host.textContent).not.toContain("Game history · 2");
  } finally {
    await act(async()=>root.unmount());
    vi.unstubAllGlobals();
  }
});

it("FR-14 separates the Lichess profile count from distinct archive results", async()=>{
  vi.stubGlobal("React",React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
  const host=document.createElement("div");
  const root=createRoot(host);
  const player={platform:"lichess" as const,username:"other",ratings:[],partial:false,checked:0,total:1,
    results:{win:1,draw:0,loss:0},rated:1};
  const game=normalize({id:"abcdefgh",players:{white:{user:{id:"other"}}},variant:"standard",rated:true,
    createdAt:1700000000000,speed:"rapid",winner:"white"},"other",true)!;
  vi.mocked(historyPage).mockResolvedValueOnce({games:[game,{...game,id:"12345678",result:"loss"}],next:[],skipped:0});
  try {
    await act(async()=>root.render(<Career player={player}/>));
    await act(async()=>host.querySelector("button")!.click());
    expect(host.textContent).toContain("1 additional loss");
    expect(host.textContent).toContain("2 rated");
    expect(host.textContent).toContain("Game history · 2");
  } finally {
    await act(async()=>root.unmount());
    vi.unstubAllGlobals();
  }
});
