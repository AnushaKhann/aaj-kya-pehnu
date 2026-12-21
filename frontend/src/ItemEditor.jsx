import { useEffect, useRef, useState } from "react";

const LISTS = ["secondary_colors", "occasions"];
const label = (text) => text.replaceAll("_", " ");

export default function ItemEditor({ item, image, api, onClose, onDone }) {
  const dialog = useRef(null);
  const [options, setOptions] = useState(null);
  const [values, setValues] = useState(item.attributes);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
    api("/options").then(setOptions).catch((e) => setError(e.message));
  }, []);

  const set = (name, value) => setValues({ ...values, [name]: value });
  const toggle = (name, option) => set(name, values[name].includes(option)
    ? values[name].filter((v) => v !== option) : [...values[name], option]);

  async function send(path, request, message) {
    setBusy(true);
    setError("");
    try {
      await api(path, request);
      await onDone(message);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  const save = (event) => {
    event.preventDefault();
    send(`/items/${item.id}`, { method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values) }, "Changes saved.");
  };

  return (
    <dialog ref={dialog} className="editor" aria-label="Edit item" onClose={onClose}>
      <form onSubmit={save}>
        <img src={image} alt={values.name} />
        <label>Name
          <input value={values.name} required
            onChange={(e) => set("name", e.target.value)} />
        </label>
        {options && Object.entries(options).map(([name, list]) =>
          LISTS.includes(name) ? (
            <fieldset key={name}>
              <legend>{label(name)}</legend>
              {list.map((o) => (
                <button type="button" key={o} aria-pressed={values[name].includes(o)}
                  onClick={() => toggle(name, o)}>{label(o)}</button>
              ))}
            </fieldset>
          ) : (
            <label key={name}>{label(name)}
              <select value={values[name]} onChange={(e) => set(name, e.target.value)}>
                {list.map((o) => <option key={o} value={o}>{label(o)}</option>)}
              </select>
            </label>
          ))}
        <label className="check">
          <input type="checkbox" checked={values.rain_friendly}
            onChange={(e) => set("rain_friendly", e.target.checked)} />
          Fine to wear in rain
        </label>
        <p role="alert">{error}</p>
        <div className="actions">
          <button className="primary" disabled={busy}>Save changes</button>
          <button type="button" onClick={() => dialog.current.close()}>Cancel</button>
          <button type="button" className="danger" disabled={busy}
            onClick={() => confirming
              ? send(`/items/${item.id}`, { method: "DELETE" }, "Item deleted.")
              : setConfirming(true)}>
            {confirming ? "Tap again to delete" : "Delete"}
          </button>
        </div>
      </form>
    </dialog>
  );
}