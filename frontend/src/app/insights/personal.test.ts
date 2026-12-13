import {it,expect} from "vitest";
import {answer,publicDeck,type Verified,queue,record,nextPuzzle,type PersonalPuzzle} from "./personal";
import type {Result} from "./batch";

it("FR-12 deduplicates across game pages ignoring move counters and prefers missed mates",()=>{
  const c={fen:"board b - - 0 4",number:4,played:"d7d6",loss:40,missed:false,only:true};
  const rows=[{game:{id:"1"},candidates:[c]},{game:{id:"2"},candidates:[
    {...c,fen:"board b - - 1 6"},{...c,fen:"board w - - 0 9",missed:true}]}] as unknown as Result[];
  expect(queue(rows).map(p=>p.game.id)).toEqual(["2","1"]);
  expect(queue([{game:{}} as Result])).toEqual([]);
});
it("FR-13/FR-16 failed puzzles return after a gap and successful recall increases spacing",()=>{
  const puzzles=[{key:"a"},{key:"b"}] as PersonalPuzzle[];
  const missed=record({},"a",false,0);
  expect(nextPuzzle(puzzles,missed,1)?.key).toBe("b");
  const both=record(missed,"b",true,2);
  expect(nextPuzzle(puzzles,both,3)).toBeUndefined();
  expect(nextPuzzle(puzzles,both,600001)?.key).toBe("a");
  const won=record(both,"a",true,600001);
  expect(won.a.due).toBe(600001+86400000);
  expect(record(won,"a",true,won.a.due).a.due).toBe(won.a.due+3*86400000);
});

it("FR-13 hides answers until solved, returning only the reply for a correct first move",()=>{
  const p={key:"p",fen:"test",line:["h5f6","g8h8","h6h7"],solution:"Nf6+ Kh8 Qxh7#",
    hints:[["knight","h5","Nf6+"],["queen","h6","Qxh7#"]]} as Verified;
  const deck=publicDeck({checked:1,total:1,legacy:false,puzzles:[p]});
  expect(deck.puzzles[0]).not.toHaveProperty("line");
  expect(deck.puzzles[0]).not.toHaveProperty("solution");
  expect(deck.puzzles[0]).not.toHaveProperty("hints");
  expect(answer(p,[],"h5f6")).toEqual({kind:"continue",reply:"g8h8"});
  expect(answer(p,["h5f6","g8h8"],"hint",1)).toEqual({kind:"hint",text:"queen"});
  expect(answer(p,["h5f6","g8h7"],"h6h7")).toEqual({kind:"wrong"});
  expect(answer(p,["h5f6","g8h8"],"h6h7")).toMatchObject({kind:"done",solution:p.solution});
});
