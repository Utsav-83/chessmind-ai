"use client";
export default function ErrorState({ reset }: { error: Error & { digest?: string }; reset: () => void }) { return <section role="alert"><h2 className="text-2xl font-semibold">Something went wrong</h2><button className="mt-4 rounded bg-blue-700 px-4 py-2 text-white" onClick={reset}>Try again</button></section>; }
