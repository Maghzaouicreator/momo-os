import { useState } from "react";
import { Logo } from "../components/Logo";
import { supabase } from "../lib/supabase";

/** One user. The account is created by hand in the Supabase dashboard; there
 *  is no sign-up. The session then lasts until they sign out. */
export function SignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setError(error.message === "Invalid login credentials" ? "That email and password don't match." : error.message);
  }

  return (
    <div className="app signin">
      <main className="screen signin-main">
        <Logo height={56} />
        <h1 style={{ fontSize: 40, fontWeight: 300, letterSpacing: "-0.02em", margin: "24px 0 4px" }}>Momo <span className="serif">OS</span></h1>
        <p className="quiet" style={{ marginTop: 0 }}>What needs you today.</p>
        <form onSubmit={submit}>
          <label className="lbl" htmlFor="email">Email</label>
          <input id="email" className="field" type="email" autoComplete="username" value={email}
            onChange={(e) => setEmail(e.target.value)} required />
          <label className="lbl" htmlFor="password">Password</label>
          <input id="password" className="field" type="password" autoComplete="current-password" value={password}
            onChange={(e) => setPassword(e.target.value)} required />
          {error && <div className="banner">{error}</div>}
          <button className="btn primary block" style={{ marginTop: 20 }} disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>
      </main>
    </div>
  );
}
