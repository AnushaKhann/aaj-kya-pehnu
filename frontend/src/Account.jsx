import { useEffect, useState } from "react";

const post = (body) => ({ method: "POST",
  headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export default function Account({ api, userId, onLogout }) {
  const [email, setEmail] = useState("");
  const [note, setNote] = useState({});
  const [confirming, setConfirming] = useState(false);

  useEffect(() => { api("/account").then((a) => setEmail(a.email)).catch(() => {}); }, []);

  async function changePassword(event) {
    event.preventDefault();
    const form = event.target;
    const data = Object.fromEntries(new FormData(form));
    try {
      await api("/account/password", post(data));
      form.reset();
      setNote({ password: "Password changed. Other devices are logged out." });
    } catch (e) { setNote({ password: e.message }); }
  }

  async function deleteAccount(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.target));
    try {
      await api("/account/delete", post(data));
      try { localStorage.removeItem("akp-settings-" + userId); } catch {}
      window.dispatchEvent(new Event("signed-out"));
    } catch (e) { setNote({ remove: e.message }); }
  }

  return (
    <div className="account">
      <section>
        <h3>Account</h3>
        <p>{email}</p>
        <button onClick={onLogout}>Log out</button>
      </section>

      <form onSubmit={changePassword}>
        <h3>Change password</h3>
        <input type="password" name="password" required autoComplete="current-password"
          aria-label="Current password" placeholder="Current password" />
        <input type="password" name="new_password" required minLength={8}
          autoComplete="new-password" aria-label="New password"
          placeholder="New password (8+ characters)" />
        <button>Change password</button>
        <p role="status">{note.password}</p>
      </form>

      <section>
        <h3>Your data</h3>
        <p>Your photos are private to your account. To label them and suggest outfits,
          photos and wardrobe details are sent to an AI provider.</p>
        {!confirming ? (
          <button className="danger" onClick={() => setConfirming(true)}>
            Delete account</button>
        ) : (
          <form onSubmit={deleteAccount}>
            <p>This permanently deletes your clothes, photos and history.</p>
            <input type="password" name="password" required aria-label="Password"
              placeholder="Your password" />
            <button className="danger">Delete everything</button>
            <button type="button" onClick={() => setConfirming(false)}>Keep my account</button>
            <p role="alert">{note.remove}</p>
          </form>
        )}
      </section>
    </div>
  );
}