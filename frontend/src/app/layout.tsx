import type { Metadata } from "next";
import Link from "next/link";
import { MockProvider } from "../mocks/provider";
import "./globals.css";

export const metadata: Metadata = { title: "ChessMind AI", description: "Your chess learning workspace" };
const navigation = [["Dashboard", "/"], ["Games", "/games"], ["Puzzles", "/puzzles"], ["Learning", "/learning"]];

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><MockProvider><header className="border-b bg-white"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-5 px-6 py-5"><Link className="text-xl font-bold" href="/">ChessMind AI</Link><nav aria-label="Main navigation" className="flex gap-7">{navigation.map(([name, href]) => <Link className="text-slate-600 hover:text-blue-700" key={href} href={href}>{name}</Link>)}</nav></div></header><main className="mx-auto max-w-6xl px-6 py-16">{children}</main></MockProvider></body></html>;
}
