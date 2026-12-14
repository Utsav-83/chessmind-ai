import {it,expect} from "vitest";
import {choosePuzzle} from "../../lib/puzzle-order";
import {respond} from "./review";
it("FR-17 answers counts and declines unrelated questions",()=>{
 const data=[{ply:3,played_move:"g2g4",label:"blunder",eval_loss:43}] as Parameters<typeof respond>[0];
 expect(respond(data,"why are there no blunders or mistakes",3).text).toContain("1 blunder");
 expect(respond(data,"who is my opponent",3).text).toContain("can’t");
});
it("FR-13 exhausts unseen positions before cycling",()=>{
 expect(choosePuzzle(["a","b","c"],["b","a"])).toBe("c");
 expect(choosePuzzle(["a","b","c"],["b","a","c"])).toBe("b");
});
