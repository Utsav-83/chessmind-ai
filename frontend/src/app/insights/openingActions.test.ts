// @vitest-environment node
import {expect,it,vi} from "vitest";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {randomUUID} from "node:crypto";
import {historyStore} from "./historyStore";
import {getRepertoire} from "./bulkActions";
import {readArchive} from "./archive";
import type {Result} from "./batch";
import type {Game} from "./historyData";

const auth=vi.hoisted(()=>({id:"tester"}));
vi.mock("../../mocks/config",()=>({mockedDomains:[]}));
vi.mock("next/headers",()=>({headers:async()=>new Headers()}));
vi.mock("../../api/client",()=>({api:async()=>({user:auth})}));
vi.mock("./archive",()=>({readArchive:vi.fn()}));

it.each(["chess_com","lichess"] as const)("FR-08/FR-14 restores only matching %s games and saves the verified moves",async platform=>{
  const root=mkdtempSync(join(tmpdir(),"chessmind-lines-"));
  vi.stubEnv("CHESSMIND_PROGRESS_DIR",root);
  try {
    const id=randomUUID(),store=historyStore(auth.id);
    const game={id:"abcdefgh",standard:true,time:Date.UTC(2026,11,10),color:"White",opening:"Italian Game"} as Game;
    store.save({id,platform,username:"test",time:1,options:{count:1},results:[{game} as Result]});
    expect((await getRepertoire(id)).missing).toBe(1);
    expect(readArchive).not.toHaveBeenCalled();
    auth.id="other";
    expect((await getRepertoire(id,true)).error).toBeTruthy();
    expect(readArchive).not.toHaveBeenCalled();
    auth.id="tester";
    vi.mocked(readArchive).mockResolvedValueOnce({games:[
      {...game,id:"unrelated",pgn:"1. d4 d5 *"},
      {...game,pgn:platform==="lichess"?"e4 e5 Nf3":"1. e4 e5 2. Nf3 *"}],next:[],skipped:0});
    const restored=await getRepertoire(id,true);
    expect(restored.rows[0].moves).toEqual(["e4","e5","Nf3"]);
    expect(restored.missing).toBe(0);
    expect(store.read(id)?.results[0].openingMoves).toEqual(restored.rows[0].moves);
    expect(await getRepertoire(id,true)).toEqual(restored);
    expect(readArchive).toHaveBeenCalledTimes(1);
  } finally {auth.id="tester";vi.clearAllMocks();vi.unstubAllEnvs();rmSync(root,{recursive:true,force:true});}
});
