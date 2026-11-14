import Link from "next/link";
export default function NotFound() { return <section><p className="text-sm font-semibold text-blue-700">404</p><h1 className="mt-2 text-4xl font-bold">Page not found</h1><Link className="mt-6 inline-block text-blue-700 underline" href="/">Return to dashboard</Link></section>; }
