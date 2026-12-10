"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "../auth/context";

const navigation = [["Dashboard", "/"], ["Games", "/games"], ["Puzzles", "/puzzles"], ["Learning", "/learning"]] as const;
const publicPaths = new Set(["/login", "/register", "/ui-preview"]);

export function Shell({ children }: { children: React.ReactNode }) {
  const { user, ready, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const isPublic = publicPaths.has(pathname);

  useEffect(() => {
    if (!ready) return;
    if (!user && !isPublic) router.replace("/login");
    if (user && isPublic) router.replace("/");
  }, [ready, user, isPublic, pathname, router]);

  if (!ready) return <div role="status" className="p-8 text-slate-600">Loading…</div>;
  if ((!user && !isPublic) || (user && isPublic)) {
    return <div role="status" className="p-8 text-slate-600">Redirecting…</div>;
  }

  return (
    <>
      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-5 px-6 py-5">
          <Link className="text-xl font-bold" href="/">ChessMind AI</Link>
          <div className="flex flex-wrap items-center gap-5">
            <nav aria-label="Main navigation" className="flex gap-7">
              {navigation.map(([name, href]) => (
                <Link className="text-slate-600 hover:text-blue-700" key={href} href={href}>{name}</Link>
              ))}
            </nav>
            {user && (
              <button
                type="button"
                className="rounded border border-slate-300 px-3 py-1 text-sm text-slate-700 hover:border-blue-400"
                onClick={() => { void logout().finally(() => router.replace("/login")); }}
              >
                Log out
              </button>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-16">{children}</main>
    </>
  );
}
