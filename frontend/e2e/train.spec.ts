import {test,expect} from "@playwright/test";
import {randomUUID,createHash} from "node:crypto";
import {unlinkSync,rmdirSync,existsSync} from "node:fs";
import {resolve,join} from "node:path";
import {historyStore} from "../src/app/insights/historyStore";
import type {Result} from "../src/app/insights/batch";

test("FR-15 FR-17 train from a review, recall and solve with browser-only progress",async({page,baseURL})=>{
  test.setTimeout(120000);
  const token=randomUUID(), id=randomUUID(), other=randomUUID(), owner="local:"+token;
  const store=historyStore(owner);
  const player={platform:"lichess" as const,username:"practice"};
  const game={id:"abcdefgh",standard:true,time:Date.now(),opponent:"Friend",format:"Rapid",
    color:"Black",opening:"King pawn",result:"win"} as Result["game"];
  const fen="rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2";
  const results=[{game,openingMoves:["f3","e5","g4","Nc6"],moves:2,loss:90,moments:[],
    mistakes:0,inaccuracies:0,blunders:1,missed:1,
    candidates:[{fen,played:"b8c6",number:2,loss:90,chance:100,only:true,missed:true}]} as unknown as Result];
  try{
    store.save({id,...player,time:Date.now(),options:{count:1},results});
    store.save({id:other,...player,username:"another",time:Date.now()-100000,options:{count:1},results});
    store.saveDeck(id,{puzzles:[{game,key:"k",number:2,fen,played:"Nc6",themes:["mate"],
      difficulty:"easy",depth:22,line:["d8h4"],solution:"2... Qh4#",hints:[["Queen","d8","Qh4#"]]}],
      total:1,checked:1,legacy:false});
    await page.context().addCookies([{name:"chessmind-progress",value:token,url:baseURL!,httpOnly:true}]);
    await page.goto("/train");
    const click=(name:string)=>page.getByRole("button",{name,exact:true}).click({timeout:20000});
    const play=async(move:string)=>{
      await page.getByLabel("Enter a move").fill(move);
      await click("Play");
    };
    const summary=async()=>{await click("Session summary");await click("Back to training");};
    await expect(page.getByText("Start training")).toBeVisible({timeout:25000});
    const select=page.getByLabel("Training review");
    await select.selectOption(other);
    await expect(page).toHaveURL(new RegExp(other));
    await page.reload();
    await expect(select).toHaveValue(other);
    await select.selectOption(id);
    await expect(page.getByText("Start training")).toBeVisible();
    await page.setViewportSize({width:390,height:844});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await expect(page.getByText("No recorded endgames")).toBeVisible();
    await click("Start training");
    await play("Qh4#");
    await click("What happens next?");
    await expect(page.getByRole("log")).toContainText("The game ends after Qh4#");

    await click("Original move");
    await expect(page.getByText("Ask about Nc6")).toBeVisible({timeout:15000});
    await click("What happens next?");
    await expect(page.getByRole("log")).toContainText("After Nc6");
    await summary();
    await click("Start training");
    await expect(page.locator("#mistake-arrow")).toHaveCount(1);
    await play("Qh9");
    await expect(page.getByText("Enter a legal move in chess notation.")).toBeVisible();
    await click("Hint 0/3");
    await click("Hint 1/3");
    await expect(page.locator("#arrowhead")).toHaveCount(0);
    await click("Hint 2/3");
    await expect(page.locator("#arrowhead")).toHaveCount(1,{timeout:15000});
    await click("Retry position");
    await expect(page.locator("#arrowhead")).toHaveCount(0);
    await page.locator('[data-square="d8"]').click();
    await page.locator('[data-square="h4"]').click();
    await click("Session summary");
    await expect(page.getByText("0 of 1 completed without help")).toBeVisible();
    await click("Back to training");
    await click("Practise opening");
    await play("c5");
    await expect(page.getByText(/Different line/)).toBeVisible({timeout:15000});
    await play("e5");
    await expect(page.getByLabel("Enter a move")).toHaveValue("",{timeout:20000});
    await click("Take back");
    await click("Explore with Stockfish");
    await expect(page.getByTestId("engine-line").first()).toBeVisible({timeout:15000});
    await page.getByTestId("engine-line").first().click();
    await expect(page.getByTestId("variation-line")).toBeVisible();
    await click("Undo move");
    await page.getByRole("button",{name:/Reopen line/}).first().click({timeout:3000});
    await expect(page.getByTestId("variation-line")).toBeVisible();
    await click("Resume recall");
    await play("e5");
    await expect(page.getByLabel("Enter a move")).toHaveValue("",{timeout:20000});
    await play("Nc6");
    await summary();
    await expect(page.getByText(/You tried c5 instead of e5/)).toBeVisible();
    await click("Solve daily set");
    await click("Hint · 0/3");
    await click("Hint · 1/3");
    await click("Hint · 2/3");
    await expect(page.locator("#arrowhead")).toHaveCount(1);
    await click("Show solution");
    await summary();
    await page.reload();
    await expect(page.getByText("4 completed")).toBeVisible();
    await expect(page.getByText("0 ready · medium target")).toBeVisible();
    expect(store.training(player).attempts).toEqual([]);
    await page.goto("/puzzles?personal=1");
    await click("Start practice");
    await click("Show solution");
    await click("See more practice");
    await page.getByRole("link",{name:/Practise mate in n/}).click({timeout:5000});
    await expect(page.getByTestId("puzzle-theme")).toContainText("mate in n");
  }finally{
    const dir=join(process.env.CHESSMIND_PROGRESS_DIR||resolve(process.cwd(),"../tools/chessmind-progress"),
      createHash("sha256").update(owner).digest("hex"));
    for(const review of [id,other])for(const suffix of [".meta",".deck",".points",".review"]){
      const file=join(dir,review+suffix);
      if(existsSync(file)) unlinkSync(file);
    }
    const progress=join(dir,createHash("sha256").update("lichess:practice").digest("hex")+".training");
    if(existsSync(progress))unlinkSync(progress);
    if(existsSync(dir))rmdirSync(dir);
  }
});
