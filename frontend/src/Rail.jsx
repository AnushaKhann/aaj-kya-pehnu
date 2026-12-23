import { useRef, useState } from "react";
import "./Rail.css";

const words = (value) => [].concat(value).join(", ").replaceAll("_", " ");

function Note({ side, title, value }) {
  return (
    <span className={"note " + side}>
      <b>{title}</b>
      <span>{words(value) || "not set"}</span>
      <svg viewBox="0 0 80 40" aria-hidden="true">
        <path d="M4 6 C 30 0, 50 34, 74 30" />
        <path className="head" d="M66 24 L75 30 L65 35" />
      </svg>
    </span>
  );
}

export default function Rail({ items, title, photo, api, onEdit, onAdd, onDeleted }) {
  const [activeId, setActiveId] = useState(null);
  const [picked, setPicked] = useState(null); // null = not selecting
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const track = useRef(null);
  const menu = useRef(null);
  const active = items.find((i) => i.id === activeId);

  const choose = (action) => { menu.current.open = false; action(); };
  const scroll = (dir) =>
    track.current.scrollBy({ left: dir * 320, behavior: "smooth" });

  function press(id, element) {
    if (picked) {
      setConfirming(false);
      setPicked(picked.includes(id)
        ? picked.filter((p) => p !== id) : [...picked, id]);
      return;
    }
    setActiveId(id);
    setTimeout(() => element.scrollIntoView(
      { behavior: "smooth", inline: "center", block: "nearest" }), 380);
  }

  async function removePicked() {
    if (!confirming) return setConfirming(true);
    try {
      for (const id of picked) await api(`/items/${id}`, { method: "DELETE" });
      setPicked(null);
      await onDeleted(`${picked.length} deleted.`);
    } catch (e) {
      setError(e.message);
    }
    setConfirming(false);
  }

  return (
    <section className="hangers">
      <header>
        <h2>{title}</h2>
        <details ref={menu}>
          <summary aria-label="Manage">⋮</summary>
          <div>
            {active && <button onClick={() => choose(() => onEdit(active))}>
              Manage selected item</button>}
            <button onClick={() => choose(onAdd)}>Add to {title.toLowerCase()}</button>
            <button onClick={() => choose(() => { setPicked([]); setActiveId(null); })}>
              Select several to delete</button>
          </div>
        </details>
      </header>

      {picked && (
        <p className="picker">
          {picked.length} selected
          <button disabled={!picked.length} onClick={removePicked}>
            {confirming ? "Tap again to delete" : "Delete"}
          </button>
          <button onClick={() => { setPicked(null); setConfirming(false); }}>Cancel</button>
        </p>
      )}
      <p role="alert">{error}</p>

      <div className="track" ref={track}>
        <ul>
          {items.map((item) => {
            const a = item.attributes;
            const open = item.id === activeId;
            return (
              <li key={item.id} className={open ? "open" : ""}>
                <button aria-label={a.name} aria-pressed={picked?.includes(item.id)}
                  onClick={(e) => press(item.id, e.currentTarget)}
                  onFocus={() => !picked && setActiveId(item.id)}
                  onPointerEnter={(e) =>
                    e.pointerType === "mouse" && !picked && setActiveId(item.id)}>
                  <span className="garment">
                    <svg viewBox="0 0 100 40" aria-hidden="true">
                      <path d="M50 18v-4c0-3 6-4 6-8a6 6 0 0 0-12 0M50 18 12 34q-4 4 2 4h72q6 0 2-4z" />
                    </svg>
                    <img src={photo(item)} alt="" />
                  </span>
                  {open && <>
                    <Note side="left top" title="Colour"
                      value={[a.primary_color, ...a.secondary_colors]} />
                    <Note side="left bottom" title="Fabric" value={a.fabric} />
                    <Note side="right top" title="Wear it to" value={a.occasions} />
                    <Note side="right bottom" title="Style" value={a.formality} />
                  </>}
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="arrows">
        <button aria-label="Scroll left" onClick={() => scroll(-1)}>‹</button>
        <button aria-label="Scroll right" onClick={() => scroll(1)}>›</button>
      </div>

      {active && (
        <p className="caption-line">
          <strong>{active.attributes.name}</strong>
          <span className="small-only">
            {words([active.attributes.primary_color, active.attributes.fabric,
              active.attributes.formality, ...active.attributes.occasions])}
          </span>
        </p>
      )}
    </section>
  );
}