import { useEffect, useRef, useState } from "react";
import "./App.css";
import ItemEditor from "./ItemEditor";
import Login from "./Login";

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
const SWATCH = { black: "#1d1b1b", white: "#ffffff", grey: "#9a9a9a",
  beige: "#d8c3a0", cream: "#f3e7c9", brown: "#7a5138", navy: "#1f2a55",
  blue: "#3a67b1", light_blue: "#a9cdee", teal: "#1f8a85", green: "#3f8f4f",
  olive: "#7d8230", yellow: "#f5d949", mustard: "#d39b1e", orange: "#ee7d32",
  red: "#cf2e36", maroon: "#752136", pink: "#ee8fb4", purple: "#7a4aa6",
  gold: "#c9a54a", silver: "#c4c7cc",
  multicolor: "conic-gradient(#d6246e, #ffb21e, #1f8a85, #7a4aa6, #d6246e)" };
const PLANS = ["college", "office", "date", "party", "wedding", "travel"];
const MOODS = ["relaxed", "confident", "comfy", "bold", "minimal", "festive"];

// cards lean towards the pointer, like picking up a photo
const lean = (e) => {
  if (e.pointerType !== "mouse") return;
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--ry", ((e.clientX - r.left) / r.width - .5) * 14 + "deg");
  e.currentTarget.style.setProperty("--rx", (.5 - (e.clientY - r.top) / r.height) * 14 + "deg");
};
const settle = (e) => {
  e.currentTarget.style.removeProperty("--rx");
  e.currentTarget.style.removeProperty("--ry");
};
const tilt = { onPointerMove: lean, onPointerLeave: settle };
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
  const [colour, setColour] = useState("");
  const [plan, setPlan] = useState(0);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => setPlan((p) => (p + 1) % PLANS.length), 2600);
    return () => clearInterval(timer);
  }, []);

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
    && i.attributes.name.toLowerCase().includes(query)
    && (!colour || i.attributes.primary_color === colour));
  const overview = filter === "All items" && !query && !colour;
  const open = (name) => {
    setFilter(name); setSearch(""); setColour(""); go("wardrobe");
  };
  const colours = [...new Set(items.map((i) => i.attributes.primary_color))];
  const plansFor = (occasion) => {
    setForm({ ...form, occasion }); setOutfit(null); go("guru");
  };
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
              <p lang="hi">आज क्या पहनूँ?</p>
              <h2>
                {settings.name ? `${settings.name}, what` : "What"} are you wearing to{" "}
                <button className="plan" onClick={() => plansFor(PLANS[plan])}>
                  <span key={plan}>{PLANS[plan]}</span>
                </button>
              </h2>
              <button className="primary" onClick={() => plansFor(PLANS[plan])}>
                Style me
              </button>
            </section>
          )}
          <nav className="chips">
            {CHIPS.map(([name]) => (
              <button key={name} aria-pressed={filter === name}
                onClick={() => open(name)}>{name}</button>
            ))}
          </nav>
          {colours.length > 1 && (
            <div className="palette" aria-label="Filter by colour">
              {colours.map((c) => (
                <button key={c} aria-label={c.replace("_", " ")} title={c.replace("_", " ")}
                  aria-pressed={colour === c} style={{ background: SWATCH[c] }}
                  onClick={() => setColour(colour === c ? "" : c)} />
              ))}
            </div>
          )}
          <div className="grid">
            {overview ? CARDS.filter(([, test]) => items.some(test)).map(([name, test]) => {
              const group = items.filter(test);
              return (
                <button className="stack" key={name} onClick={() => open(name)}>
                  <span className="pile">
                    {group.slice(-3).map((i) => <img key={i.id} src={photo(i)} alt="" />)}
                  </span>
                  <strong>{name}</strong>
                  <small>{group.length} {group.length === 1 ? "piece" : "pieces"}</small>
                </button>
              );
            }) : shown.map((item) => (
              <button className="polaroid" key={item.id} {...tilt}
                onClick={() => setEditing(item)}>
                <img src={photo(item)} alt="" />
                <span>{item.attributes.name}</span>
              </button>
            ))}
          </div>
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
      <fieldset className="pick">
        <legend>Where are you going?</legend>
        {OCCASIONS.map((o) => (
          <button key={o} aria-pressed={form.occasion === o}
            onClick={() => setForm({ ...form, occasion: o })}>{o}</button>
        ))}
      </fieldset>
      <fieldset className="pick">
        <legend>How do you want to feel?</legend>
        {MOODS.map((m) => (
          <button key={m} aria-pressed={form.mood === m}
            onClick={() => setForm({ ...form, mood: form.mood === m ? "" : m })}>{m}</button>
        ))}
        <input {...field("mood")} aria-label="Mood in your own words"
          placeholder="or say it your way" />
      </fieldset>
      <div className="controls">
        <label>City<input {...field("city")} /></label>
        <label>Wardrobe
          <select {...field("wardrobe")}>
            <option>womenswear</option>
            <option>menswear</option>
          </select>
        </label>
        <button className="primary" onClick={styleMe} disabled={!!busy}>
          {busy === "style" ? "Styling…" : "Style me"}
        </button>
      </div>

      {outfit && (
        <section>
          <div className="board">
            {outfit.item_ids.map((id) => {
              const item = items.find((i) => i.id === id);
              return item && (
                <figure className="polaroid" key={id} {...tilt}>
                  <img src={photo(item)} alt="" />
                  <span>{item.attributes.name}</span>
                </figure>
              );
            })}
          </div>
          <p className="sticky">
            <b>Feels like {outfit.weather.feels_like_c}°C</b>
            {outfit.reason}
          </p>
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