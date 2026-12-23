import { useRef, useState } from "react";

const TYPES = "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif";
const REASONS = {
  "Not saved: not_clothing": "That doesn’t look like clothing.",
  "Not saved: multiple_items": "Several items found. Crop to one and retry.",
  "Not saved: unclear_image": "Too unclear. Try a sharper photo.",
};

export default function Upload({ api, items, onSaved, onEdit }) {
  const [queue, setQueue] = useState([]);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const nextId = useRef(0);

  const patch = (id, changes) =>
    setQueue((q) => q.map((e) => (e.id === id ? { ...e, ...changes } : e)));

  function add(files) {
    const fresh = [...files].map((file) => ({
      id: nextId.current++, file, url: URL.createObjectURL(file), note: "",
      status: file.size > 10 * 1024 * 1024 ? "failed" : "ready",
      message: file.size > 10 * 1024 * 1024 ? "Over 10 MB." : "",
    }));
    setQueue((q) => [...q, ...fresh]);
  }

  function remove(entry) {
    URL.revokeObjectURL(entry.url);
    setQueue((q) => q.filter((e) => e.id !== entry.id));
  }

  const waiting = queue.filter((e) => e.status === "ready" || e.status === "failed");

  async function send() {
    setBusy(true);
    // one at a time, to stay inside the free AI limits
    for (const entry of waiting) {
      patch(entry.id, { status: "reading", message: "" });
      try {
        const body = new FormData();
        body.append("image", entry.file);
        body.append("notes", entry.note);
        const saved = await api("/items", { method: "POST", body });
        patch(entry.id, { status: "done", itemId: saved.id,
          message: saved.attributes.name });
        await onSaved();
      } catch (e) {
        patch(entry.id, { status: "failed", message: REASONS[e.message] || e.message });
        if (e.message.startsWith("Daily limit")) break;
      }
    }
    setBusy(false);
  }

  return (
    <section>
      <h2>Add to your wardrobe</h2>
      <div className={over ? "dropzone over" : "dropzone"}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (!busy) add(e.dataTransfer.files); }}>
        <p>Drop photos here</p>
        <small>One clothing item per photo. JPG, PNG, WebP or iPhone HEIC.</small>
        <div>
          <label className="pill">Choose photos
            <input type="file" multiple accept={TYPES} disabled={busy}
              onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
          </label>
          <label className="pill camera">Take a photo
            <input type="file" accept="image/*" capture="environment" disabled={busy}
              onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
          </label>
        </div>
      </div>

      <ul className="queue">
        {queue.map((entry) => (
          <li key={entry.id} className={entry.status}>
            <img src={entry.url} alt={entry.file.name} />
            {entry.status === "ready" && (
              <input aria-label="Note" placeholder="Note, e.g. linen" maxLength={300}
                value={entry.note} disabled={busy}
                onChange={(e) => patch(entry.id, { note: e.target.value })} />
            )}
            <p role="status">
              {entry.status === "reading" ? "Reading…" : entry.message || "Ready"}
            </p>
            {entry.status === "done" ? (
              <button onClick={() => {
                const item = items.find((i) => i.id === entry.itemId);
                if (item) onEdit(item);
              }}>Check details</button>
            ) : entry.status !== "reading" && (
              <button disabled={busy} onClick={() => remove(entry)}>Remove</button>
            )}
          </li>
        ))}
      </ul>

      {waiting.length > 0 && (
        <button className="primary" disabled={busy} onClick={send}>
          {busy ? "Adding…" : `Add ${waiting.length} to wardrobe`}
        </button>
      )}
    </section>
  );
}