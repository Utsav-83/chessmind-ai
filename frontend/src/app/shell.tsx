"use client";
import {ChessLoader} from "../components/ChessLoader";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "../auth/context";

import { LayoutDashboard, Library, ChartSpline, Puzzle, Dumbbell, ChartNoAxesCombined, LogOut, Sun, Moon } from "lucide-react";
import { PieceSvg } from "../components/newui/board/pieces";

const icons = [LayoutDashboard, Library, ChartSpline, Puzzle, Dumbbell, ChartNoAxesCombined];
const navigation = [["Dashboard", "/"], ["Games", "/games"], ["Player Insights", "/insights"], ["Puzzles", "/puzzles"], ["Train", "/train"], ["Learning", "/learning"]] as const;
const publicPaths = new Set(["/login", "/register", "/ui-preview"]);

export function Shell({ children }: { children: React.ReactNode }) {
  const { user, ready, logout } = useAuth();
  const [light, setLight] = useState(false);
  useEffect(() => {
    setLight(localStorage.getItem("chessmind-theme") === "light");
  }, []);
  useEffect(() => {
    document.body.dataset.theme = light ? "light" : "dark";
  }, [light]);
  const pathname = usePathname();
  const isAuthPage = pathname === "/login" || pathname === "/register";
  const router = useRouter();
  const isPublic = publicPaths.has(pathname);

  useEffect(() => {
    if (!ready) return;
    if (!user && !isPublic) router.replace("/login");
    if (user && isAuthPage) router.replace("/");
  }, [ready, user, isPublic, isAuthPage, router]);

  if (!ready) return <ChessLoader label="Loading…"/>;
  if ((!user && !isPublic) || (user && isAuthPage)) {
    return <div role="status" className="p-8 text-slate-600">Redirecting…</div>;
  }

  return (
    <>
      <header className="site-header">
        <div className="container-row">
          <Link className="brand" href="/">
            <span aria-hidden><PieceSvg piece="wN" /></span>ChessMind AI
          </Link>
          {!isAuthPage && (
            <nav aria-label="Main navigation">
              {navigation.map(([name, href], index) => {
                const Icon = icons[index];
                const current = pathname === href || (href !== "/" && pathname.startsWith(href + "/"));
                return (
                  <Link key={href} href={href} aria-current={current ? "page" : undefined}>
                    <Icon size={18} aria-hidden />{name}
                  </Link>
                );
              })}
            </nav>
          )}
          <div className="account-actions">
            <button aria-label={light ? "Use dark theme" : "Use light theme"} onClick={() => {
              localStorage.setItem("chessmind-theme", light ? "dark" : "light");
              setLight(!light);
            }}>
              {light ? <Moon size={18} /> : <Sun size={18} />}
            </button>
            {user && <button onClick={() => void logout().finally(() => router.replace("/login"))}>
              <LogOut size={16} aria-hidden />Log out
            </button>}
          </div>
        </div>
      </header>
      <main className={isAuthPage ? "auth-screen" : "workspace"}>
        {isAuthPage && <div className="auth-art" aria-hidden><PieceSvg piece="wN" /></div>}
        {children}
      </main>
    </>
  );
}
