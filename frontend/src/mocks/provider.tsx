"use client";
import { useEffect, useState } from "react";
import { mockedDomains } from "./config";

export function MockProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    async function start() {
      if (mockedDomains.length) {
        const { worker } = await import("./worker");
        await worker.start({ onUnhandledRequest: "bypass" });
      }
      if (active) setReady(true);
    }
    void start();
    return () => { active = false; };
  }, []);
  // Don't render children until MSW is ready to intercept requests
  if (!ready) return <div className="p-8">Loading…</div>;
  const badge = mockedDomains.length > 0 ? (
    <aside className="sticky top-0 z-50 bg-amber-300 px-4 py-2 text-center text-sm font-bold text-amber-950">
      MOCK DATA: {mockedDomains.join(", ")}
    </aside>
  ) : null;
  return <>{badge}{children}</>;
}
