/* The family password stays in memory. Store only wrapped archive keys for
   this tab, or for this browser when the reader explicitly asks for it. */
(() => {
  const root = document.body.dataset.root || "./";
  const files = ["data/portal.enc", "paternal/data/genealogy.enc", "maternal/data/genealogy.enc"];
  const token = "family-archive-v3";
  const decode = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const decrypt = (key, iv, data) => crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data);
  const importKey = (key) => crypto.subtle.importKey("raw", key, "AES-GCM", false, ["decrypt"]);
  const read = (buffer) => JSON.parse(new TextDecoder().decode(buffer));
  const keyStore = () =>
    new Promise((resolve, reject) => {
      const req = indexedDB.open(token, 1);
      req.onupgradeneeded = () => req.result.createObjectStore("keys");
      req.onsuccess = () => resolve(req.result);
      req.onerror = req.onblocked = () => reject(new Error("Storage unavailable"));
    });
  async function deviceKey(create) {
    const db = await keyStore();
    const fresh =
      create && (await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]));
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction("keys", "readwrite"),
          store = tx.objectStore("keys");
        const get = store.get("device");
        get.onsuccess = () => {
          if (!get.result && fresh) store.put(fresh, "device");
        };
        tx.oncomplete = () => resolve(get.result || fresh);
        tx.onabort = tx.onerror = () => reject(new Error("Storage unavailable"));
      });
    } finally {
      db.close();
    }
  }
  function get(name, where = "localStorage") {
    try {
      return window[where].getItem(name);
    } catch {
      return null;
    }
  }
  function clear() {
    for (const type of ["localStorage", "sessionStorage"])
      try {
        window[type].removeItem(token);
      } catch {}
  }
  async function lock() {
    document.body.style.visibility = "hidden";
    clear();
    try {
      const db = await keyStore();
      db.transaction("keys", "readwrite").objectStore("keys").clear();
      db.close();
    } catch {}
    try {
      localStorage.setItem(token + "-lock", Date.now());
    } catch {}
    history.replaceState(null, "", location.pathname);
    location.reload();
  }
  window.addEventListener("storage", (e) => {
    if (e.key === token + "-lock") {
      try {
        sessionStorage.removeItem(token);
      } catch {}
      location.reload();
    }
  });
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) location.reload();
  });
  window.addEventListener("pagehide", (e) => {
    if (e.persisted) document.body.style.visibility = "hidden";
  });
  async function save(keys, remember) {
    const key = await deviceKey(true),
      iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      Uint8Array.from(keys.flatMap((buf) => [...new Uint8Array(buf)])),
    );
    (remember ? localStorage : sessionStorage).setItem(token, JSON.stringify([[...iv], [...new Uint8Array(ct)]]));
  }
  async function restore(saved) {
    const [iv, ct] = JSON.parse(saved);
    const raw = await decrypt(await deviceKey(false), new Uint8Array(iv), new Uint8Array(ct));
    return files.map((_, n) => raw.slice(32 * n, 32 * (n + 1)));
  }
  async function unwrap(envelope, base) {
    for (const slot of envelope.slots) {
      try {
        const key = await crypto.subtle.deriveKey(
          { name: "PBKDF2", salt: decode(slot.salt), iterations: envelope.iter || 200000, hash: "SHA-256" },
          base,
          { name: "AES-GCM", length: 256 },
          false,
          ["decrypt"],
        );
        return await decrypt(key, decode(slot.iv), decode(slot.wdek));
      } catch {}
    }
    throw new Error("password");
  }
  async function fetchFile(path) {
    const res = await fetch(root + path, { cache: "no-cache" });
    if (!res.ok) throw new Error("load");
    return path.endsWith("bin") ? new Uint8Array(await res.arrayBuffer()) : res.json();
  }
  function open(show) {
    const form = document.querySelector("#vault-form");
    const field = document.querySelector("#vault-password");
    const btn = form.querySelector("button[type=submit]");
    const error = document.querySelector("#vault-error");
    const saved = get(token, "sessionStorage") || get(token);
    let payload;
    async function attempt(password, remember, auto) {
      btn.disabled = true;
      error.textContent = "Opening the archive…";
      try {
        if (!crypto.subtle) throw new Error("crypto");
        payload ||= await Promise.all([...files, "data/edition.bin"].map(fetchFile));
        const [hub, paternal, maternal, extra] = payload;
        if (!auto && !password) throw new Error("password");
        const base =
          password &&
          (await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]));
        const keys = base
          ? await Promise.all([hub, paternal, maternal].map((env) => unwrap(env, base)))
          : await restore(saved);
        const [h, p, m] = await Promise.all(
          [hub, paternal, maternal].map(async (env, i) =>
            read(await decrypt(await importKey(keys[i]), decode(env.iv), decode(env.ct))),
          ),
        );
        const ex = read(await decrypt(await importKey(decode(h.media.key)), extra.slice(0, 12), extra.slice(12)));
        if (base) {
          clear();
          try {
            await save(keys, remember);
          } catch {
            /* Storage is optional. */
          }
        }
        field.value = "";
        error.textContent = "";
        ArchiveMedia.setKey(h.media.key);
        if (document.body.dataset.archive === "p") p.sources.push(...ex.extra.map((r) => ({ ...r, extra: true })));
        for (const person of p.people)
          person.sourceIds = [...new Set(person.sourceIds.concat(ex.references[person.id] || []))];
        p.timeline.forEach((ev, i) => {
          if (ex.events[i]) ev.sourceIds = ex.events[i];
        });
        show({ h, p, m, ex });
        document.querySelector("#vault-gate").classList.add("hidden");
      } catch (err) {
        if (auto) clear();
        error.textContent = auto
          ? ""
          : err.message === "password"
            ? "Check the family password and try again."
            : err.message === "crypto"
              ? "Open this page over HTTPS in a recent browser."
              : "The archive couldn’t open. Check your connection and try again.";
        if (err.message !== "password") payload = null;
      } finally {
        btn.disabled = false;
      }
    }
    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      if (!btn.disabled) attempt(field.value.trim(), document.querySelector("#vault-remember").checked, false);
    });
    if (saved) attempt(null, false, true);
  }
  window.ArchiveVault = { open, lock };
})();
