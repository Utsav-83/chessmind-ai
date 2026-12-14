"use client";
import {ChessLoader} from "../../components/ChessLoader";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useState, useEffect, Suspense } from "react";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/context";

function LoginForm() {
  const { login } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (searchParams.get("expired") === "1") {
      setError("Your session expired. Please sign in again.");
    }
  }, [searchParams]);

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
    <section className="mx-auto max-w-md rounded-card border border-line bg-card p-8">
      <h1 className="text-3xl font-bold">Sign in</h1>
      <form className="mt-7 grid gap-4" onSubmit={onSubmit}>
        <label className="grid gap-1 text-sm font-medium">
          Email
          <input
            className="rounded border border-line p-3"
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
            className="rounded border border-line p-3"
            type="password"
            autoComplete="current-password"
            required
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {error && <p role="alert" className="text-sm text-error">{error}</p>}
        <button className="rounded bg-accent p-3 font-semibold text-accent-text disabled:opacity-60" type="submit" disabled={pending}>
          {pending ? "Signing in…" : "Continue"}
        </button>
      </form>
      {pending && <ChessLoader label="Signing in…"/>}
      <p className="mt-4 text-sm text-muted">
        No account? <Link className="text-move-best underline" href="/register">Create one</Link>
      </p>
    </section>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<ChessLoader label="Loading…"/>}>
      <LoginForm />
    </Suspense>
  );
}
