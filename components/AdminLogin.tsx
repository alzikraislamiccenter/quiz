"use client";

import { useState } from "react";

export default function AdminLogin() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const login = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/login", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to sign in.");
      window.location.reload();
    } catch (err) { setError((err as Error).message); setBusy(false); }
  };

  return <main className="admin-login-wrap"><strong className="quiz-title">Nasheed Recitation Quiz · Admin</strong><section className="admin-login-card"><div className="eyebrow">Administrator access</div><h1>Welcome back</h1><p>Sign in to review submissions and assign marks.</p><form onSubmit={login}><label>Admin password<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>{error && <div className="error" role="alert">{error}</div>}<button className="primary-button" disabled={busy}>{busy ? "Signing in…" : "Sign in"} <span>→</span></button></form></section></main>;
}
