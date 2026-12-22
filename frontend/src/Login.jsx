import { useState } from "react";

export default function Login({ api, onLogin }) {
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = JSON.stringify(Object.fromEntries(new FormData(event.target)));
      onLogin(await api(creating ? "/auth/register" : "/auth/login", {
        method: "POST", headers: { "Content-Type": "application/json" }, body }));
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <img src="/logo.png" alt="Aaj Kya Pehnu" />
      <form onSubmit={submit}>
        {creating && <input name="name" aria-label="Name" placeholder="Name" required />}
        {creating && <input name="invite" aria-label="Invite code"
          placeholder="Invite code (if you were given one)" />}
        <input name="email" type="email" aria-label="Email" placeholder="Email" required />
        <input name="password" type="password" aria-label="Password"
          placeholder="Password (8+ characters)" minLength={8} required />
        <p role="alert">{error}</p>
        <button className="primary" disabled={busy}>
          {creating ? "Create account" : "Log in"}
        </button>
        <button type="button" onClick={() => { setCreating(!creating); setError(""); }}>
          {creating ? "I already have an account" : "Create a new account"}
        </button>
      </form>
    </main>
  );
}