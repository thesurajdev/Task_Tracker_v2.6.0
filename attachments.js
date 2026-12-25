(() => {
  const DB_NAME = "task-tracker-media";
  const STORE = "attachments";
  let dbPromise;
  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE, { keyPath: "id" });
          store.createIndex("taskId", "taskId", { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Could not open local attachment storage."));
    });
    return dbPromise;
  }
  async function transaction(mode, action) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const store = tx.objectStore(STORE);
      let result;
      try { result = action(store); } catch (error) { reject(error); return; }
      tx.oncomplete = () => resolve(result?.result);
      tx.onerror = () => reject(tx.error || new Error("Attachment storage failed."));
      tx.onabort = () => reject(tx.error || new Error("Attachment storage was cancelled."));
    });
  }
  const makeId = () => `media-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  async function save(taskId, file) {
    const id = makeId();
    const record = { id, taskId, name: file.name, type: file.type || "application/octet-stream", size: file.size, blob: file, createdAt: new Date().toISOString() };
    await transaction("readwrite", (store) => store.put(record));
    return { id, name: record.name, type: record.type, size: record.size };
  }
  async function remove(id) { await transaction("readwrite", (store) => store.delete(id)); }
  async function removeForTask(taskId) {
    const records = await listRecords(taskId);
    if (!records.length) return;
    await transaction("readwrite", (store) => records.forEach((record) => store.delete(record.id)));
  }
  async function listRecords(taskId) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const request = db.transaction(STORE, "readonly").objectStore(STORE).index("taskId").getAll(taskId);
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }
  async function get(id) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const request = db.transaction(STORE, "readonly").objectStore(STORE).get(id);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  }
  async function open(id) {
    // Open a lightweight tab synchronously on the user click, before IndexedDB resolves,
    // so Chrome does not treat media preview as an unsolicited popup.
    const previewTab = window.open("about:blank", "_blank");
    const record = await get(id);
    if (!record?.blob) { previewTab?.close(); throw new Error("This attachment is not available in local storage."); }
    const url = URL.createObjectURL(record.blob);
    // Preview only explicitly supported passive media types. SVG is downloaded rather than
    // opened as an active document because it can contain script and external references.
    const safePreviewTypes = new Set([
      "image/png", "image/jpeg", "image/gif", "image/webp", "image/avif", "image/bmp",
      "video/mp4", "video/webm", "video/ogg",
      "audio/mpeg", "audio/mp4", "audio/aac", "audio/wav", "audio/ogg", "audio/webm",
      "application/pdf"
    ]);
    const previewable = safePreviewTypes.has(String(record.type || "").toLowerCase());
    if (previewable && previewTab) {
      previewTab.opener = null;
      previewTab.location.href = url;
    } else {
      previewTab?.close();
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = record.name;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    }
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);
  }
  async function clearAll() {
    await transaction("readwrite", (store) => store.clear());
  }
  async function exportAll() {
    const db = await openDB();
    const records = await new Promise((resolve, reject) => {
      const request = db.transaction(STORE, "readonly").objectStore(STORE).getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
    const toBase64 = (blob) => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    return Promise.all(records.map(async (record) => ({ id: record.id, taskId: record.taskId, name: record.name, type: record.type, size: record.size, data: await toBase64(record.blob) })));
  }
  async function importAll(records = []) {
    if (!Array.isArray(records)) throw new Error("The backup attachment list is invalid.");
    const prepared = [];
    const importedIds = new Set();
    const perTaskCount = new Map();
    const perTaskSize = new Map();
    const fromBase64 = (data, type) => {
      if (typeof data !== "string" || data.length > 140 * 1024 * 1024) throw new Error("An attachment in this backup is too large or invalid.");
      let binary;
      try { binary = atob(data); } catch (_) { throw new Error("An attachment in this backup is not valid base64 data."); }
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      return new Blob([bytes], { type: type || "application/octet-stream" });
    };
    for (const record of records) {
      if (!record?.id || !record?.taskId || typeof record.data !== "string") throw new Error("An attachment entry in this backup is invalid.");
      if (importedIds.has(String(record.id))) throw new Error("The backup contains duplicate attachment IDs.");
      importedIds.add(String(record.id));
      const size = Number(record.size) || 0;
      if (size < 0 || size > 20 * 1024 * 1024) throw new Error("A backup attachment exceeds the 20 MB per-file limit.");
      const count = (perTaskCount.get(String(record.taskId)) || 0) + 1;
      const total = (perTaskSize.get(String(record.taskId)) || 0) + size;
      if (count > 10 || total > 100 * 1024 * 1024) throw new Error("A task in this backup exceeds the attachment limits.");
      perTaskCount.set(String(record.taskId), count);
      perTaskSize.set(String(record.taskId), total);
      const blob = fromBase64(record.data, record.type);
      if (blob.size !== size) throw new Error("An attachment size does not match its backup metadata.");
      prepared.push({
        id: String(record.id), taskId: String(record.taskId),
        name: String(record.name || "attachment").slice(0, 255),
        type: String(record.type || "application/octet-stream").slice(0, 120),
        size, blob, createdAt: new Date().toISOString()
      });
    }
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      store.clear();
      for (const record of prepared) store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("Attachment restore failed."));
      tx.onabort = () => reject(tx.error || new Error("Attachment restore was cancelled."));
    });
  }
  self.TaskTrackerAttachments = { save, remove, removeForTask, listRecords, get, open, clearAll, exportAll, importAll };
})();
