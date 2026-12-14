import {test,expect} from "@playwright/test";
test("FR-04 FR-17 real Stockfish report, persistent arrow and report questions",async({page})=>{
  test.setTimeout(160000);
  await page.goto("/games/f42c534b-2927-5c2a-b0d6-de1a468da553");
  await page.getByTestId("start-analysis").click();
  await expect(page.getByTestId("analysis-report")).toBeVisible({timeout:120000});
  const rows=await page.evaluate(()=>JSON.parse(sessionStorage.getItem("chessmind.report.v2:f42c534b-2927-5c2a-b0d6-de1a468da553")??"[]"));
  console.log(rows.length,await page.getByTestId("summary-card").innerText());
  expect(rows).toHaveLength(147);
  expect(rows.every((p:{nodes:number;mock?:boolean})=>!p.mock&&p.nodes>0)).toBe(true);
  const arrow=page.getByLabel("Show best move arrow",{exact:true});
  await arrow.check();
  for(const ply of [5,6,7,8]){
    await page.locator('button[data-ply="'+ply+'"]').click();
    await expect(arrow).toBeChecked();
    await expect(page.locator("#arrowhead")).toHaveCount(1);
  }
  await page.locator('button[data-ply="1"]').click();
  const tutor=page.getByRole("region",{name:"Selected move coach"});
  await tutor.getByLabel("Question about this move").fill("What if I played a3?");
  await tutor.getByRole("button",{name:"Ask coach"}).click();
  await expect(tutor).toContainText("a3 allows",{timeout:15000});
  await tutor.getByLabel("Question about this move").fill("What happens next?");
  await tutor.getByRole("button",{name:"Ask coach"}).click();
  await expect(tutor).toContainText("After a3");
  await page.getByLabel("Coach question").fill("why are there no blunders or mistakes");
  await page.getByTestId("coach-ask").click();
  await expect(page.getByTestId("coach-answer")).toContainText("blunder");
  await expect(page.getByText(/MOCK_LLM_TIMEOUT/)).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("analysis-report")).toBeVisible();
});
test("FR-13 new standard position after refresh",async({page})=>{
  await page.goto("/puzzles");
  await expect(page.getByTestId("puzzle-theme")).toBeVisible();
  const previous=await page.evaluate(()=>Object.keys(localStorage).find(k=>k.startsWith("chessmind.tactics.")));
  expect(previous).toBeTruthy();
  await page.reload();
  await expect(page.getByTestId("puzzle-theme")).toBeVisible();
  expect(await page.evaluate(k=>JSON.parse(localStorage.getItem(k!)!).seen.length,previous)).toBe(2);
  for(let i=0;i<5;i++){
    await page.getByRole("button",{name:"Show solution"}).click();
    await expect(page.getByText("Solution revealed after give-up.")).toBeVisible();
    if(i<4)await page.getByRole("button",{name:"Next puzzle"}).click();
  }
  await expect(page.getByText(/Building fundamentals.*0% independent/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Building fundamentals.*0% independent/)).toBeVisible();
});
