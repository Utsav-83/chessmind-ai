import {expect,it} from "vitest";
import {repertoire,branches,openingRows,type OpeningRow} from "./repertoire";
import type {Result} from "./batch";
const game=(i:number,opening="Italian Game",color="White",result="win")=>({
  id:String(i),time:i,opening,color,result,standard:true,variant:"standard",rated:true,rating:1500,other:1500,timeout:false,format:"Blitz",opponent:"Other"
});
const make=(i:number,opening?:string,color?:string,result?:string):OpeningRow=>({
  game:game(i,opening,color,result),moves:["e4","e5","Nf3","Nc6","Bc4"],errors:[],count:0
});

it("FR-14 separates colors and formats, counts draws as half and excludes small samples from ranking",()=>{
  const rows=[make(0),make(1),make(2,undefined,"White","draw"),make(3,"Scotch Game"),
    ...[4,5,6].map(i=>make(i,"French Defense","White","loss")),make(7,undefined,"Black")];
  const r=repertoire(rows,"White","");
  expect(r.total).toBe(7);
  expect(r.best?.name).toBe("Italian Game");
  expect(r.best?.score).toBe(83);
  expect(r.weakest?.name).toBe("French Defense");
  expect(repertoire(rows,"Black","").best).toBeUndefined();
  expect(repertoire(rows,"White","Rapid").total).toBe(0);
});
it("FR-08 branches only follow the selected prefix and never count missing moves",()=>{
  const rows=[make(1),make(2),make(3)];
  rows[1].moves=["e4","c5"];
  rows[2].moves=[];
  expect(branches(rows,["e4"]).map(x=>x.san).sort()).toEqual(["c5","e5"]);
  expect(branches(rows,["d4"])).toEqual([]);
});
it("FR-15 flags a repeated error only at the same decision in three distinct games",()=>{
  const err={played:"Nf3",number:2,best:"Bc4",loss:15,line:"2. Bc4"};
  const results=[1,2,3].map(i=>({game:game(i),openingMoves:make(i).moves,openingErrors:[err]})) as unknown as Result[];
  const rows=openingRows([...results,results[0]]);
  expect(rows).toHaveLength(3);
  expect(repertoire(rows,"White","").groups[0].repeated[0].count).toBe(3);
  rows[2].moves=["e4","c5","Nf3"];
  expect(repertoire(rows,"White","").groups[0].repeated).toHaveLength(0);
});
it("FR-14 older reviews retain the original error count and only matched move examples",()=>{
  const example={number:2,played:"Nf3",best:"Bc4",loss:15,line:"2. Bc4"};
  const old={game:game(1),signals:{areas:{opening:{errors:2,example}}}} as unknown as Result;
  const [row]=openingRows([old]);
  expect(row.count).toBe(2);
  expect(row.errors).toEqual([example]);
  expect(row.moves).toEqual([]);
});

it("FR-14 groups named variants without ranking unknown openings or dropping the original label",()=>{
  const rows=[make(1,"Caro Kann Defense Exchange Variation"),make(2,"Caro Kann Defense Main Line"),make(3,"Undefined")];
  const r=repertoire(rows,"White","",true);
  expect(r.groups.map(g=>g.name)).toEqual(["Caro Kann Defense","Unclassified"]);
  expect(r.groups[0].items[0].game.opening).toContain("Exchange");
  expect(repertoire(rows,"White","",false).groups.length).toBe(3);
});
