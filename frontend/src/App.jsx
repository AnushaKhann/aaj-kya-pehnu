import { useEffect, useRef, useState } from "react";
import "./App.css";
import ItemEditor from "./ItemEditor";
import Login from "./Login";
import Rail from "./Rail";

const OCCASIONS = ["college", "office", "interview", "date", "party",
  "wedding", "festival", "travel", "home", "gym"];
const ETHNIC = ["kurta", "kurti", "saree", "lehenga_set", "kurta_set",
  "salwar_suit", "salwar", "churidar", "dhoti", "sherwani",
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
function saved(key) {
  try { return JSON.parse(localStorage.getItem(key)) || {}; }
  catch { return {}; }
}
const photo = (item) => "/api/images/" + item.image_path.split("/").pop();

async function api(path, options) {
  const res = await fetch("/api" + path, options);
  if (res.status === 401 && !path.startsWith("/auth")) {
    window.dispatchEvent(new Event("signed-out"));
  }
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

function Wardrobe({ user, onLogout }) {
  const storeKey = "akp-settings-" + user.id;
  const [settings, setSettings] = useState(() => ({
    name: user.name, city: "Delhi", wardrobe: "womenswear",
    ...saved(storeKey) }));
  const [splash, setSplash] = useState(true);
  const menu = useRef(null);
  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ occasion: "college",
    wardrobe: settings.wardrobe, city: settings.city, mood: "" });
  const [outfit, setOutfit] = useState(null);
  const [rating, setRating] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");

  const [editing, setEditing] = useState(null);
  const [view, setView] = useState("wardrobe");
  const [filter, setFilter] = useState("All items");
  const [search, setSearch] = useState("");

  const load = () => api("/items").then(setItems);
  useEffect(() => { load().catch((e) => setMessage(e.message)); }, []);

  useEffect(() => {
    const timer = setTimeout(() => setSplash(false), 2200);
    return () => clearTimeout(timer);
  }, []);

  function saveSettings(event) {
    event.preventDefault();
    const next = Object.fromEntries(new FormData(event.target));
    setSettings(next);
    setForm({ ...form, city: next.city, wardrobe: next.wardrobe });
    try { localStorage.setItem(storeKey, JSON.stringify(next)); }
    catch { setMessage("Your browser blocked saving."); return; }
    setMessage("Settings saved.");
  }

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

  const go = (next) => { setView(next); setMessage(""); menu.current?.close(); };
  const query = search.trim().toLowerCase();
  const match = [...CHIPS, ...CARDS].find(([name]) => name === filter)[1];
  const shown = items.filter((i) => match(i)
    && i.attributes.name.toLowerCase().includes(query));
  const overview = filter === "All items" && !query;
  const open = (name) => { setFilter(name); setSearch(""); go("wardrobe"); };
  const link = (id, label) => (
    <button aria-current={view === id ? "page" : undefined} onClick={() => go(id)}>
      {label}
    </button>
  );

  return (
    <>
      {splash && (
        <div className="splash" onClick={() => setSplash(false)}>
          <img src="/logo.png" alt="Aaj Kya Pehnu" />
        </div>
      )}

      <header className="topbar">
        <button className="round" aria-label="Profile and settings"
          onClick={() => go("settings")}>
          {settings.name.trim().charAt(0).toUpperCase() || "☺"}
        </button>
        <div>
          <button className="round add" aria-label="Upload items"
            onClick={() => go("upload")}>+</button>
          <button className="round burger" aria-label="Open menu"
            onClick={() => menu.current.showModal()}>
            <span /><span />
          </button>
        </div>
      </header>

      <dialog ref={menu} className="drawer" aria-label="Menu"
        onClick={(e) => e.target === menu.current && menu.current.close()}>
        <nav>
          <button className="close" aria-label="Close menu"
            onClick={() => menu.current.close()}>✕</button>
          {link("wardrobe", "Wardrobe")}
          {link("guru", "Ask your Fashion Guru")}
          {link("upload", "Upload items")}
          {link("settings", "Settings")}
        </nav>
      </dialog>

      {editing && (
        <ItemEditor item={editing} image={photo(editing)} api={api}
          onClose={() => setEditing(null)}
          onDone={async (text) => {
            await load();
            setEditing(null);
            setOutfit(null);
            setMessage(text);
          }} />
      )}

      <main>
        {view === "wardrobe" && (
          <input className="search" type="search" aria-label="Search your wardrobe"
            placeholder="Search your wardrobe…" value={search}
            onChange={(e) => setSearch(e.target.value)} />
        )}
        <p role="status">{message}</p>
        <div className="view" key={view + filter}>

        {view === "wardrobe" && (<>
          {overview && (
            <section className="hero">
              <div>
                <h2>{settings.name ? `Hi ${settings.name}, ` : ""}aaj kya pehnu?</h2>
                <p>{items.length} pieces in your wardrobe</p>
              </div>
              <button onClick={() => go("guru")}>Style me</button>
            </section>
          )}
          <nav className="chips">
            {CHIPS.map(([name]) => (
              <button key={name} aria-pressed={filter === name}
                onClick={() => open(name)}>{name}</button>
            ))}
          </nav>
          {filter === "Tops" && !query ? (
            <Rail items={shown} title={filter} photo={photo} api={api}
              onEdit={setEditing} onAdd={() => go("upload")}
              onDeleted={async (text) => { await load(); setMessage(text); }} />
          ) : (
          <div className="grid">
            {overview ? CARDS.filter(([, test]) => items.some(test)).map(([name, test], n) => {
              const group = items.filter(test);
              return (
                <button className="card" key={name} style={{ "--i": n }}
                  onClick={() => open(name)}>
                  <img src={photo(group[group.length - 1])} alt="" />
                  <strong>{name}</strong>
                  <small>{group.length} {group.length === 1 ? "item" : "items"}</small>
                </button>
              );
            }) : shown.map((item, n) => (
              <button className="card" key={item.id} style={{ "--i": n }}
                onClick={() => setEditing(item)}>
                <img src={photo(item)} alt="" />
                <span className="caption">{item.attributes.name}</span>
              </button>
            ))}
          </div>
          )}
          {!overview && shown.length === 0 && <p>No items found here.</p>}
        </>)}

        {view === "upload" && (<>
          <h2>Upload items</h2>
          <label className="drop">
            {busy === "upload" ? "Reading your photo…"
              : "Choose a photo of one clothing item (JPG, PNG, WebP or iPhone HEIC)"}
            <input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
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

        {view === "settings" && (<>
          <h2>Settings</h2>
          <form className="controls" onSubmit={saveSettings}>
            <label>Your name<input name="name" defaultValue={settings.name} /></label>
            <label>Home city
              <input name="city" defaultValue={settings.city} required />
            </label>
            <label>Wardrobe
              <select name="wardrobe" defaultValue={settings.wardrobe}>
                <option>womenswear</option>
                <option>menswear</option>
              </select>
            </label>
            <button>Save settings</button>
          </form>
          <p><button onClick={onLogout}>Log out</button></p>
        </>)}
        </div>
      </main>
    </>
  );
}

export default function App() {
  const [user, setUser] = useState(undefined); // undefined = still checking

  useEffect(() => {
    const out = () => setUser(null);
    window.addEventListener("signed-out", out);
    api("/auth/me").then(setUser).catch(out);
    return () => window.removeEventListener("signed-out", out);
  }, []);

  const logout = () =>
    api("/auth/logout", { method: "POST" }).then(() => setUser(null));

  if (user === undefined) return null;
  if (!user) return <Login api={api} onLogin={setUser} />;
  return <Wardrobe user={user} onLogout={logout} />;
}