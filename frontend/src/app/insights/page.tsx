"use client";
import {ChessLoader} from "../../components/ChessLoader";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Search, Printer, Grid2X2, ChartNoAxesCombined, BookOpen, Target, CalendarDays, Swords, GraduationCap, Sparkles } from "lucide-react";
import { mockedDomains } from "../../mocks/config";
import { listAccounts, loadGames, platforms, syncPlayer, type Account, type RecordGame } from "./data";
import { Panels, tabs, type Tab } from "./Panels";
import { searchPlayer, type PublicPlayer } from "./search";
import { Career, recentReports } from "./Career";
import {savedReviews} from "./bulkActions";
import type {Saved} from "./progress";
import { BulkPanel, lastEnginePlayer, selectReview } from "./BulkPanel";
import { PlayerResult } from "./PlayerResult";
import "./insights.css";

const demo = mockedDomains.includes("games") || mockedDomains.includes("integrations") || mockedDomains.includes("auth");
const icons = [Grid2X2,ChartNoAxesCombined,BookOpen,Target,CalendarDays,Swords,GraduationCap,Sparkles];

export default function InsightsPage() {
  const [games,setGames]=useState<RecordGame[]>([]);
  const [tab,setTab]=useState<Tab>("Overview");
  const [platform,setPlatform]=useState("");
  const [format,setFormat]=useState("");
  const [accounts,setAccounts]=useState<Account[]>([]);
  const [account,setAccount]=useState<Account>();
  const [busy,setBusy]=useState("Loading games…");
  const [error,setError]=useState("");
  const [search,setSearch]=useState(false);
  const [site,setSite]=useState<Account["platform"]>("chess_com");
  const [username,setUsername]=useState("");
  const [savedPlayers,setSavedPlayers]=useState<PublicPlayer[]>([]);
  function listReports() { setSavedPlayers(recentReports().map(report=>report.player)); }
  useEffect(listReports,[]);
  const [lastReview,setLastReview]=useState<ReturnType<typeof lastEnginePlayer>>();
  const [history,setHistory]=useState<Saved[]>([]);
  const [historyError,setHistoryError]=useState(false);
  const [live,setLive]=useState<PublicPlayer>();
  useEffect(()=>{
    if(live) return;
    let active=true;
    setLastReview(lastEnginePlayer());
    savedReviews().then(rows=>{if(active){setHistory(rows);setHistoryError(false);}})
      .catch(()=>{if(active) setHistoryError(true);});
    return ()=>{active=false;};
  },[live]);
  const [searching,setSearching]=useState(false);
  const [lookupError,setLookupError]=useState("");
  const current=useRef<AbortController|null>(null);

  async function load(which?:Account, sync?:{site:Account["platform"];name:string;until?:string;previousCount?:number}) {
    current.current?.abort();
    const controller=new AbortController();
    current.current=controller;
    const {signal}=controller;
    setError("");
    setBusy(sync?"Syncing public games…":"Loading games…");
    try {
      let active=which;
      if (!demo) {
        if (sync) active=await syncPlayer(sync.site,sync.name,signal,sync.until);
        const linked=await listAccounts(signal);
        if (signal.aborted) return;
        setAccounts(linked);
        active=linked.find(a=>a.id===active?.id)??linked[0];
        if (!active) {setSearch(true);return;}
      }
      setBusy("Reading games and saved analysis…");
      const data=await loadGames(signal,active);
      if (!signal.aborted && sync?.until && data.length===sync.previousCount) {
        setError("No additional playable games were returned for this period.");
      }
      if (signal.aborted) return;
      setGames(data);
      setAccount(active);
      setPlatform("");
      setFormat("");
      setTab("Overview");
      setSearch(false);
      setLive(undefined);
    } catch (e) {
      if (!signal.aborted) setError(e instanceof Error?e.message:"Unable to load games.");
    } finally {
      if (!signal.aborted) setBusy("");
    }
  }
  useEffect(()=>{void load();return ()=>current.current?.abort();},[]);

  const match = games.find(g => g.site===platforms[site] && g.player.toLowerCase()===username.trim().toLowerCase());
  function resetLookup() {
    setLive(undefined);
    setLookupError("");
  }

  async function lookup(event: FormEvent) {
    event.preventDefault();
    if (searching) return;
    resetLookup();
    setSearching(true);
    try {
      const result = await searchPlayer(site, username);
      if ("error" in result) setLookupError(result.error);
      else setLive(result.profile);
    } catch {
      setLookupError("Search was interrupted. Please try again.");
    } finally {
      setSearching(false);
    }
  }

  function showLibrary() {
    resetLookup();
    setSearch(false);
    if (match) {
      setPlatform(match.site);
      setFormat("");
      setTab("Overview");
    }
  }

  const available=games.filter(g=>!platform||g.site===platform);
  const visible=available.filter(g=>!format||g.format===format);
  const players=[...new Set(visible.map(g=>g.player))].join(" + ");
  const filters=[...new Set(available.map(g=>g.format))];
  function go(t:Tab) {setTab(t);window.scrollTo(0,0);}
  return <div className="insights">
    <header className="pi-row"><div><h1>Player Insights</h1>
      <p>{search ? "Live public lookup · Chess.com and Lichess" :
        (players || account?.username || "Chess.com & Lichess") + (demo ? " · Selected PGNs only" : " · Imported games only")}</p></div>
      <div className="pi-actions">
        <button disabled={searching || !!busy} onClick={()=>{resetLookup();setSearch(!search);}} aria-expanded={search}>
          <Search size={16}/>{search ? "Back to insights" : "Find player"}
        </button>
        {!search && <button disabled={!visible.length} onClick={()=>{go("Coach report");requestAnimationFrame(()=>window.print());}}><Printer size={16}/>Print report</button>}
      </div>
    </header>
    {!live && historyError && <p role="alert">Saved reviews could not be loaded. Refresh to retry.</p>}
    {!live && !!history.length && <details className="pi-library">
      <summary>Saved Stockfish reviews · {history.length}</summary>
      <p>Reopen a report to see progress, goals and personal puzzles.</p>
      {history.map(r=><div className="pi-row" key={r.id}>
        <span>{r.username} · {platforms[r.platform]}<small>{new Date(r.time).toLocaleString()} · {r.count} {r.count===1?"game":"games"}</small></span>
        <div className="pi-actions"><button disabled={!!busy||searching} onClick={()=>{
          window.history.replaceState(null,"","#review-progress");
          selectReview(r,r.id);
          setUsername(r.username);setSite(r.platform);setSearch(true);setLookupError("");
          setLive({username:r.username,platform:r.platform,ratings:[],partial:false,checked:0});
        }}>View progress</button></div>
      </div>)}
    </details>}
    {!live && savedPlayers.length>0 && <div className="pi-actions">
      <small>Recent reports in this tab</small>
      {savedPlayers.map(player=><button key={player.platform+":"+player.username} disabled={!!busy || searching}
        onClick={()=>{
          setSite(player.platform);
          setUsername(player.username);
          setLookupError("");
          setSearch(true);
          setLive(player);
        }}>Reopen {player.username} · {platforms[player.platform]}</button>)}
    </div>}
    {!live && lastReview && <div className="pi-actions"><button disabled={!!busy || searching} onClick={()=>{
      setSite(lastReview.platform);
      setUsername(lastReview.username);
      setSearch(true);
      setLookupError("");
      setLive(savedPlayers.find(p=>p.platform===lastReview.platform && p.username===lastReview.username)
        ?? {...lastReview,ratings:[],partial:false,checked:0});
    }}>Reopen Stockfish analysis · {lastReview.username} · {platforms[lastReview.platform]}</button></div>}
    {search && <section className="pi-search">
      <h2>Find a player</h2>
      <p>Look up a public profile and current ratings. The last two completed reports stay in this tab. Searches do not link accounts or add games to your library.</p>
      <form onSubmit={lookup} className="pi-actions">
        <input aria-label="Username" value={username} required maxLength={30} disabled={searching}
          autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="Enter a username"
          onChange={e=>{resetLookup();setUsername(e.target.value);}}/>
        <select aria-label="Player platform" value={site} disabled={searching}
          onChange={e=>{resetLookup();setSite(e.target.value as Account["platform"]);}}>
          <option value="chess_com">Chess.com</option><option value="lichess">Lichess</option>
        </select>
        <button className="pi-primary" disabled={searching}><Search size={16}/>{searching?"Searching…":"Search live"}</button>
        {match && <button type="button" disabled={searching} onClick={showLibrary}>View selected games</button>}
      </form>
      {searching && <ChessLoader label={"Checking "+platforms[site]+"…"}/>}
      {lookupError && <p role="alert">{lookupError}</p>}
    </section>}
    {live && <>{live.checked>0 && <PlayerResult player={live}/>}
      <BulkPanel key={"engine"+live.platform+live.username} platform={live.platform} username={live.username}/>
      <Career key={live.platform+live.username} player={live} onSaved={listReports}/></>}
    {live && !demo && <section className="pi-actions">
      <button disabled={!!busy} onClick={()=>{
        void load(undefined,{site:live.platform,name:live.username});
      }}>Link & sync games</button>
      <small>This imports up to 500 games into your library.</small>
    </section>}
    {busy&&<ChessLoader label={busy}/>}
    {error&&<div className="pi-actions"><span role="alert">{error}</span><button onClick={()=>void load(account)}>Reload library</button></div>}
    {!search && <>
    {!demo&&accounts.length>0&&<section><div className="pi-actions">
      <select aria-label="Linked player" value={account?.id??""} disabled={!!busy} onChange={e=>void load(accounts.find(a=>a.id===e.target.value))}>
        {accounts.map(a=><option key={a.id} value={a.id}>{a.username} · {platforms[a.platform]}</option>)}
      </select>
      {account&&<button disabled={!!busy} onClick={()=>void load(account,{site:account.platform,name:account.username})}>Refresh games</button>}
      {account && games.length>0 && <button disabled={!!busy} onClick={()=>{
        const oldest = games[0];
        const until = new Date(Date.parse(oldest.date+"T"+oldest.time+"Z")-1).toISOString();
        void load(account,{site:account.platform,name:account.username,until,previousCount:games.length});
      }}>Import older games</button>}
    </div>{account&&<p>{[account.profile.title,account.profile.display_name,account.profile.country,account.profile.join_date&&"Joined "+account.profile.join_date,account.imported_count+" imported",account.sync_status].filter(Boolean).join(" · ")}</p>}</section>}
    {account && <details className="pi-profile">
      <summary>Public account details</summary>
      <p>{account.profile.counts?.total ?? "Unknown"} games reported by the platform · Last active {account.profile.last_online?.slice(0,10) ?? "unknown"}</p>
      {Object.entries(account.ratings).map(([type,value])=><div className="pi-row" key={type}>
        <span>{type}</span><small>{value.rating}{value.provisional?" provisional":""}{value.best?" · Peak "+value.best:""}</small>
      </div>)}
      <p>ChessMind is independent and is not affiliated with Chess.com or Lichess.</p>
    </details>}
    {games.length>0&&<>
      <div className="pi-row pi-controls">
        <small>{visible.length} games · {visible.filter(g=>g.review).length} with Stockfish analysis</small>
        <div className="pi-actions">
          <select aria-label="Platform" value={platform} onChange={e=>{setPlatform(e.target.value);setFormat("");}}>
            <option value="">All platforms</option>{[...new Set(games.map(g=>g.site))].map(s=><option key={s}>{s}</option>)}
          </select>
          <select aria-label="Format" value={format} onChange={e=>setFormat(e.target.value)}>
            <option value="">All formats in these games</option>{filters.map(f=><option key={f}>{f}</option>)}
          </select>
        </div>
      </div>
      <div className="pi-tabs">{tabs.map((name,i)=>{const Icon=icons[i];return <button key={name} aria-pressed={tab===name} onClick={()=>go(name)}><Icon size={16}/>{name}</button>;})}</div>
      {!!visible.length&&<Panels key={[platform,format,account?.id,tab].join("/")} games={visible} tab={tab} go={go} demo={demo}/>}
    </>}
    {!busy&&!games.length&&!error&&<p>{demo?"This session has no selected demo games.":"No imported games available. Find a player or refresh an existing account."}</p>}
    </>}
  </div>;
}
