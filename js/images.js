// Pictures for image-occlusion cards, kept in this device's IndexedDB like the PDFs (they do not sync between devices).
(function (root) {
  const DB_NAME = 'estudio-imagenes';
  const STORE = 'images';
  const MAX_BYTES = 10 * 1024 * 1024;
  // First bytes of each format we accept; the file name or type the browser reports can lie.
  const SIGNATURES = [
    ['image/png', [0x89, 0x50, 0x4e, 0x47]],
    ['image/jpeg', [0xff, 0xd8, 0xff]],
    ['image/gif', [0x47, 0x49, 0x46, 0x38]],
    ['image/webp', [0x52, 0x49, 0x46, 0x46]],
  ];

  /** The image type of a file from its first bytes, or null if it is not one we accept. */
  function sniff(head) {
    const match = SIGNATURES.find(([, sig]) => sig.every((b, i) => head[i] === b));
    return match ? match[0] : null;
  }

  /** Why a file cannot be used, or null if it is fine. */
  function check(size, head) {
    if (!size) return 'La imagen está vacía.';
    if (size > MAX_BYTES) return `La imagen es muy grande (máximo ${MAX_BYTES / 1048576} MB).`;
    if (!sniff(head)) return 'Usa una imagen PNG, JPG, GIF o WebP.';
    return null;
  }

  let dbPromise = null;
  function db() {
    dbPromise = dbPromise || new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  async function run(mode, work) {
    const tx = (await db()).transaction(STORE, mode);
    const request = work(tx.objectStore(STORE));
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve(request ? request.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('No se pudo guardar la imagen.'));
    });
  }

  /** Checks and stores a picture. @returns {Promise<string>} its id */
  async function add(file) {
    const head = [...new Uint8Array(await file.slice(0, 4).arrayBuffer())];
    const problem = check(file.size, head);
    if (problem) throw new Error(problem);
    if (navigator.storage && navigator.storage.persist) await navigator.storage.persist();
    const id = `img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    await run('readwrite', store => store.add({ id, addedAt: Date.now(), blob: file.slice(0, file.size, sniff(head)) }));
    return id;
  }

  // One object URL per picture for the whole session: cards of the same image share it.
  const urls = new Map();

  /** A URL to show the picture, or null if it is not on this device. */
  async function url(id) {
    if (urls.has(id)) return urls.get(id);
    const row = await run('readonly', store => store.get(id));
    const link = row ? URL.createObjectURL(row.blob) : null;
    urls.set(id, link);
    return link;
  }

  /** Deletes pictures no card uses any more. */
  async function removeUnused(usedIds) {
    const keep = new Set(usedIds);
    const ids = await run('readonly', store => store.getAllKeys());
    const unused = ids.filter(id => !keep.has(id));
    if (unused.length) await run('readwrite', store => unused.forEach(id => store.delete(id)));
    return unused.length;
  }

  const api = { MAX_BYTES, sniff, check, add, url, removeUnused };
  root.Images = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
