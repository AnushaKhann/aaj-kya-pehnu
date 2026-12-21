import { useEffect, useState } from "react";
import "./App.css";

const OCCASIONS = ["college", "office", "interview", "date", "party",
  "wedding", "festival", "travel", "home", "gym"];
const ETHNIC = ["kurta", "kurti", "saree", "lehenga_set", "kurta_set",
  "salwar_suit", "salwar", "churidar", "dhoti", "palazzo", "sherwani",
  "nehru_jacket", "dupatta", "juttis", "kolhapuris"];
const type = (i) => i.attributes.garment_type;
const CHIPS = [
  ["All items", () => true],
  ["Tops", (i) => i.category === "top"],
  ["Bottoms", (i) => i.category === "bottom"],
  ["Dresses", (i) => i.category === "one_piece"],
  ["Outerwear", (i) => i.category === "outerwear"],
  ["Footwear", (i) => i.category === "footwear"],
  ["Bags", (i) => type(i) === "bag"],
  ["Accessories", (i) => i.category === "accessory" && type(i) !== "bag"],
];
const CARDS = [...CHIPS.slice(1),
  ["Activewear", (i) => i.attributes.occasions.includes("gym")],
  ["Ethnic wear", (i) => ETHNIC.includes(type(i))],
  ["Winter wear", (i) => ["warm", "very_warm"].includes(i.attributes.warmth)],
];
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

  const [view, setView] = useState("wardrobe");
  const [filter, setFilter] = useState("All items");
  const [search, setSearch] = useState("");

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

  const go = (next) => { setView(next); setMessage(""); };
  const query = search.trim().toLowerCase();
  const match = [...CHIPS, ...CARDS].find(([name]) => name === filter)[1];
  const shown = items.filter((i) => match(i)
    && i.attributes.name.toLowerCase().includes(query));
  const overview = filter === "All items" && !query;
  const open = (name) => { setFilter(name); setSearch(""); go("wardrobe"); };
  const nav = (id, label) => (
    <button className={view === id ? "nav active" : "nav"} onClick={() => go(id)}>
      {label}
    </button>
  );

  return (
    <div className="app">
      <aside>
        <h1><img src="/logo.png" alt="Aaj Kya Pehnu" /></h1>
        <button className="guru" aria-pressed={view === "guru"}
          onClick={() => go("guru")}>Ask your Fashion Guru</button>
        {nav("wardrobe", "Wardrobe")}
        {nav("upload", "Upload items")}
      </aside>

      <main>
        <header>
          <input type="search" aria-label="Search your wardrobe"
            placeholder="Search your wardrobe…" value={search}
            onChange={(e) => { setSearch(e.target.value); go("wardrobe"); }} />
          <button onClick={() => go("upload")}>+ Upload items</button>
        </header>
        <p role="status">{message}</p>

        {view === "wardrobe" && (<>
          <nav className="chips">
            {CHIPS.map(([name]) => (
              <button key={name} aria-pressed={filter === name}
                onClick={() => open(name)}>{name}</button>
            ))}
          </nav>
          <div className="grid">
            {overview ? CARDS.map(([name, test]) => {
              const group = items.filter(test);
              return (
                <button className="card" key={name} onClick={() => open(name)}>
                  {group.length
                    ? <img src={photo(group[group.length - 1])} alt="" />
                    : <div className="empty">Nothing yet</div>}
                  <strong>{name}</strong>
                  <small>{group.length} {group.length === 1 ? "item" : "items"}</small>
                </button>
              );
            }) : shown.map((item) => (
              <figure className="card" key={item.id}>
                <img src={photo(item)} alt="" />
                <figcaption>{item.attributes.name}</figcaption>
              </figure>
            ))}
          </div>
          {!overview && shown.length === 0 && <p>No items found here.</p>}
        </>)}

        {view === "upload" && (<>
          <h2>Upload items</h2>
          <label className="drop">
            {busy === "upload" ? "Reading your photo…"
              : "Choose a photo of one clothing item (JPG, PNG or WebP)"}
            <input type="file" accept="image/jpeg,image/png,image/webp"
              onChange={upload} disabled={!!busy} />
          </label>
        </>)}

        {view === "guru" && (<>
          <h2>Ask your Fashion Guru</h2>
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

        </>)}
      </main>
    </div>
  );
}