"use client";
export default function ErrorState({ reset }: { error: Error & { digest?: string }; reset: () => void }) { return <section role="alert"><h2 className="text-2xl font-semibold">Something went wrong</h2><button className="mt-4 rounded bg-accent px-4 py-2 text-accent-text" onClick={reset}>Try again</button></section>; }
