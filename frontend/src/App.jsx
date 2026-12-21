import { useEffect, useState } from "react";
import "./App.css";

const OCCASIONS = ["college", "office", "interview", "date", "party",
  "wedding", "festival", "travel", "home", "gym"];
const photo = (item) => "/api/images/" + item.image_path.split("/").pop();

async function api(path, options) {
  const res = await fetch("/api" + path, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data.detail === "string" ? data.detail
      : "Something went wrong. Check that the backend is running.");
  }
  return data;
}
const json = (body) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export default function App() {
  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ occasion: "college",
    wardrobe: "womenswear", city: "Delhi", mood: "" });
  const [outfit, setOutfit] = useState(null);
  const [rating, setRating] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");

  const load = () => api("/items").then(setItems);
  useEffect(() => { load().catch((e) => setMessage(e.message)); }, []);

  async function run(label, task) {
    setBusy(label);
    setMessage("");
    try { await task(); } catch (e) { setMessage(e.message); }
    setBusy("");
  }

  const styleMe = () => run("style", async () => {
    setOutfit(null);
    setRating("");
    setComment("");
    setOutfit(await api("/recommend", json(form)));
  });

  const upload = (event) => {
    const input = event.target;
    const file = input.files[0];
    if (!file) return;
    run("upload", async () => {
      const body = new FormData();
      body.append("image", file);
      await api("/items", { method: "POST", body });
      await load();
      setMessage("Added to your wardrobe.");
      input.value = "";
    });
  };

  const sendFeedback = (accepted) => run("feedback", async () => {
    await api(`/outfits/${outfit.outfit_id}/feedback`, json({
      accepted, rating: rating ? Number(rating) : null,
      comment: comment || null }));
    setMessage("Feedback saved.");
  });

  const field = (name) => ({
    value: form[name],
    onChange: (e) => setForm({ ...form, [name]: e.target.value }),
  });

  return (
    <main>
      <h1>Aaj kya pehnu?</h1>

      <div className="controls">
        <label>Occasion
          <select {...field("occasion")}>
            {OCCASIONS.map((o) => <option key={o}>{o}</option>)}
          </select>
        </label>
        <label>Wardrobe
          <select {...field("wardrobe")}>
            <option>womenswear</option>
            <option>menswear</option>
          </select>
        </label>
        <label>City<input {...field("city")} /></label>
        <label>Mood<input {...field("mood")} placeholder="relaxed" /></label>
        <button onClick={styleMe} disabled={!!busy}>
          {busy === "style" ? "Styling…" : "Style me"}
        </button>
      </div>

      <p role="status">{message}</p>

      {outfit && (
        <section>
          <div className="rail">
            {outfit.item_ids.map((id) => {
              const item = items.find((i) => i.id === id);
              return item && (
                <figure key={id}>
                  <img src={photo(item)} alt={item.attributes.name} />
                  <figcaption>{item.attributes.name}</figcaption>
                </figure>
              );
            })}
          </div>
          <p>Feels like {outfit.weather.feels_like_c}°C. {outfit.reason}</p>
          <div className="controls">
            <label>Rating after wearing
              <select value={rating} onChange={(e) => setRating(e.target.value)}>
                <option value="">Not yet</option>
                {[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}
              </select>
            </label>
            <label>Comment
              <input value={comment} placeholder="too warm"
                onChange={(e) => setComment(e.target.value)} />
            </label>
            <button onClick={() => sendFeedback(true)} disabled={!!busy}>
              Wear this
            </button>
            <button className="quiet" onClick={() => sendFeedback(false)}
              disabled={!!busy}>
              Not for me
            </button>
          </div>
        </section>
      )}

      <h2>Your wardrobe</h2>
      <label className="upload">
        {busy === "upload" ? "Reading your photo…" : "Add a clothing photo"}
        <input type="file" accept="image/jpeg,image/png,image/webp"
          onChange={upload} disabled={!!busy} />
      </label>
      {items.length === 0 && <p>No clothes yet. Add your first photo.</p>}
      <div className="grid">
        {items.map((item) => (
          <figure key={item.id}>
            <img src={photo(item)} alt={item.attributes.name} />
            <figcaption>{item.attributes.name}</figcaption>
          </figure>
        ))}
      </div>
    </main>
  );
}