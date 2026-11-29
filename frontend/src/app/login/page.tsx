"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/context";

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setPending(true);
    try {
      await login(email, password);
      router.push("/");
    } catch (cause) {
      setError(cause instanceof ApiError ? `${cause.code}: ${cause.message}` : cause instanceof Error ? cause.message : "Sign in failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-8">
      <h1 className="text-3xl font-bold">Sign in</h1>
      <form className="mt-7 grid gap-4" onSubmit={onSubmit}>
        <label className="grid gap-1 text-sm font-medium">
          Email
          <input
            className="rounded border border-slate-300 p-3"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Password
          <input
            className="rounded border border-slate-300 p-3"
            type="password"
            autoComplete="current-password"
            required
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button className="rounded bg-blue-700 p-3 font-semibold text-white disabled:opacity-60" type="submit" disabled={pending}>
          {pending ? "Signing in…" : "Continue"}
        </button>
      </form>
      <p className="mt-4 text-sm text-slate-600">
        No account? <Link className="text-blue-700 underline" href="/register">Create one</Link>
      </p>
    </section>
  );
}
