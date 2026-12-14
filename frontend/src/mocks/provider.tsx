"use client";
import {ChessLoader} from "../components/ChessLoader";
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
  if (!ready) return <ChessLoader label="Loading…"/>;
  const badge = mockedDomains.length > 0 ? (
    <aside className="bg-warning/10 px-4 py-1 text-center text-xs font-medium text-warning">
      MOCK DATA: {mockedDomains.join(", ")}
    </aside>
  ) : null;
  return <>{badge}{children}</>;
}
