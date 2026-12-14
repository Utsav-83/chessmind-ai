"use client";
import {ChessLoader} from "../../components/ChessLoader";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/context";

export default function RegisterPage() {
  const { register } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setPending(true);
    try {
      await register(email, password, displayName.trim() || undefined);
      router.push("/");
    } catch (cause) {
      setError(cause instanceof ApiError ? `${cause.code}: ${cause.message}` : cause instanceof Error ? cause.message : "Registration failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="mx-auto max-w-md rounded-card border border-line bg-card p-8">
      <h1 className="text-3xl font-bold">Create account</h1>
      <form className="mt-7 grid gap-4" onSubmit={onSubmit}>
        <label className="grid gap-1 text-sm font-medium">
          Display name
          <input
            className="rounded border border-line p-3"
            type="text"
            autoComplete="name"
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
          />
        </label>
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
            autoComplete="new-password"
            required
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {error && <p role="alert" className="text-sm text-error">{error}</p>}
        <button className="rounded bg-accent p-3 font-semibold text-accent-text disabled:opacity-60" type="submit" disabled={pending}>
          {pending ? "Creating…" : "Register"}
        </button>
      </form>
      {pending && <ChessLoader label="Creating account…"/>}
      <p className="mt-4 text-sm text-muted">
        Already registered? <Link className="text-move-best underline" href="/login">Sign in</Link>
      </p>
    </section>
  );
}
