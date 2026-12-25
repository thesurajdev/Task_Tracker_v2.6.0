(() => {
  const $ = (id) => document.getElementById(id);
  const U = () => window.TaskTrackerUtils;
  let state = { categories: [], task: null, selected: [], pendingFiles: [], removedIds: new Set(), handlers: {} };
  const iconPlus = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`;
  const markup = () => `
    <div class="tt-form-backdrop" id="task-modal" hidden>
      <section class="tt-form-dialog" role="dialog" aria-modal="true" aria-labelledby="task-form-title">
        <header class="tt-form-header"><div><span class="tt-form-kicker">TASK DETAILS</span><h2 id="task-form-title">Add task</h2><p>Set what needs doing and when to be reminded.</p></div><button class="tt-close" id="close-modal" type="button" aria-label="Close dialog">×</button></header>
        <form id="task-form" novalidate>
          <input id="task-id" type="hidden">
          <label class="tt-field"><span>1. Task Name <b>*</b></span><input id="task-title" type="text" maxlength="160" placeholder="e.g. Prepare monthly emailer" required autocomplete="off"></label>
          <section class="tt-field">
            <div class="tt-field-head"><span>2. Task Category</span><button id="task-manage-categories" type="button" class="tt-link-button">Add / remove categories</button></div>
            <div id="task-category-options" class="tt-category-options"><span class="tt-muted">No categories added yet.</span></div>
          </section>
          <div class="tt-form-grid">
            <label class="tt-field"><span>3. Reminder</span><select id="task-frequency"><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="yearly">Yearly</option><option value="once">Once</option></select></label>
            <label class="tt-field"><span>4. Reminder Time</span><input id="task-reminder" type="time" value="10:00" required></label>
          </div>
          <label class="tt-field"><span>5. Start Date</span><input id="task-start-date" type="date" required></label>
          <section class="tt-field tt-remarks-field">
            <span>6. Remarks</span>
            <textarea id="task-remarks" rows="4" maxlength="12000" placeholder="Add any details: text, numbers, URLs, instructions, references…"></textarea>
            <div class="tt-attachment-area" id="attachment-drop-zone">
              <input id="task-attachments" type="file" multiple accept="image/*,video/*,audio/*,.pdf,.txt,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip" hidden>
              <button type="button" id="choose-attachments" class="tt-attach-button">＋ Attach files</button>
              <span class="tt-attachment-hint">Images, video, audio, PDF and documents · up to 20 MB each</span>
              <div class="tt-attachment-list" id="task-attachment-list"></div>
            </div>
          </section>
          <p class="tt-form-error" id="task-form-error" role="alert" aria-live="polite"></p>
          <footer class="tt-form-actions"><button id="delete-task-modal" type="button" class="tt-delete-button" hidden>Delete task</button><span class="tt-actions-spacer"></span><button id="cancel-task" type="button" class="tt-cancel-button">Cancel</button><button type="submit" class="tt-save-button">Save task <span>→</span></button></footer>
        </form>
      </section>
    </div>
    <div class="tt-category-backdrop" id="category-modal" hidden>
      <section class="tt-category-dialog" role="dialog" aria-modal="true" aria-labelledby="category-title">
        <header class="tt-category-header"><div><span class="tt-form-kicker">TASK ORGANISATION</span><h2 id="category-title">Manage categories</h2><p>Add, rename or remove the categories used by your tasks.</p></div><button class="tt-close" id="close-categories" type="button" aria-label="Close categories">×</button></header>
        <div class="tt-category-manager-list" id="category-manager-list"></div>
        <form class="tt-category-add-form" id="category-add-form"><input id="new-category-name" type="text" maxlength="40" placeholder="Add a category name" autocomplete="off" required><button type="submit">＋ Add category</button></form>
        <div class="tt-category-footer"><span>Removing a category only removes its label. Tasks and reminders stay safe.</span><button type="button" id="done-categories">Done</button></div>
      </section>
    </div>`;
  function renderCategoryChoices() {
    const container = $("task-category-options");
    if (!container) return;
    container.innerHTML = state.categories.length ? state.categories.map((category) => `<label class="tt-category-choice"><input type="checkbox" name="task-category" value="${U().escapeHTML(category)}" ${state.selected.includes(category) ? "checked" : ""}><span>${U().escapeHTML(category)}</span></label>`).join("") : `<span class="tt-muted">No categories yet. Add one using “Add / remove categories”.</span>`;
  }
  function renderAttachments() {
    const container = $("task-attachment-list");
    if (!container) return;
    const existing = (state.task?.attachments || []).filter((item) => !state.removedIds.has(item.id));
    const pending = state.pendingFiles.map((file, index) => ({ id: `pending-${index}`, name: file.name, size: file.size, pending: true }));
    const list = [...existing, ...pending];
    container.innerHTML = list.length ? list.map((item) => `<div class="tt-attachment-chip"><span class="tt-attachment-icon">${item.pending ? "＋" : "↗"}</span><span class="tt-attachment-name" title="${U().escapeHTML(item.name)}">${U().escapeHTML(item.name)}</span><small>${formatSize(item.size)}</small><button type="button" data-remove-attachment="${U().escapeHTML(item.id)}" aria-label="Remove ${U().escapeHTML(item.name)}">×</button></div>`).join("") : "";
  }
  function formatSize(size) {
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} KB`;
    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  }
  function renderManager() {
    const counts = state.handlers.getCategoryCounts ? state.handlers.getCategoryCounts() : {};
    $("category-manager-list").innerHTML = state.categories.length ? state.categories.map((category, index) => `<div class="tt-category-manager-row"><span class="tt-category-dot" aria-hidden="true"></span><input type="text" maxlength="40" value="${U().escapeHTML(category)}" data-category-name="${index}" aria-label="Category name"><small>${counts[category] || 0} tasks</small><button type="button" data-category-rename="${index}" class="tt-category-save">Save</button><button type="button" data-category-remove="${index}" class="tt-category-remove" aria-label="Remove ${U().escapeHTML(category)}">×</button></div>`).join("") : `<p class="tt-muted">No categories yet. Add one below.</p>`;
  }
  function open(options = {}) {
    state = { ...state, categories: [...(options.categories || [])], task: options.task || null, selected: [...(options.selectedCategories || U().categoriesFor(options.task || {}))], pendingFiles: [], removedIds: new Set(), handlers: options.handlers || {} };
    const root = $("task-form-root");
    if (!root) throw new Error("Task form mount point is missing.");
    root.innerHTML = markup();
    const task = state.task;
    $("task-id").value = task?.id || "";
    $("task-form-title").textContent = task ? "Edit task" : "Add task";
    $("task-title").value = task?.title || "";
    $("task-frequency").value = task?.frequency || "once";
    $("task-reminder").value = task?.reminderTime || "10:00";
    $("task-start-date").value = task ? U().taskDate(task) : (options.startDate || U().localDate());
    $("task-remarks").value = task?.remarks ?? task?.notes ?? "";
    $("delete-task-modal").hidden = !task;
    renderCategoryChoices();
    renderAttachments();
    $("task-modal").hidden = false;
    bindEvents();
    setTimeout(() => $("task-title")?.focus(), 30);
  }
  function bindEvents() {
    $("task-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      setError("");
      const result = buildTask(values(), state.task);
      if (result.error) { setError(result.error); $(result.focus)?.focus(); return; }
      const submit = $("task-form").querySelector('[type="submit"]');
      submit.disabled = true;
      submit.textContent = "Saving…";
      let addedAttachmentIds = [];
      let taskSaved = false;
      try {
        const attachmentResult = await persistAttachments(result.task.id);
        addedAttachmentIds = attachmentResult.added.map((item) => item.id);
        result.task.attachments = attachmentResult.attachments;
        const saved = await state.handlers.onSave?.(result.task);
        if (saved === false) {
          for (const id of addedAttachmentIds) await TaskTrackerAttachments.remove(id);
          addedAttachmentIds = [];
          return;
        }
        taskSaved = true;
        for (const id of state.removedIds) {
          try { await TaskTrackerAttachments.remove(id); }
          catch (cleanupError) { console.warn("A removed attachment could not be cleaned up:", cleanupError); }
        }
        close();
      } catch (error) {
        if (!taskSaved) {
          for (const id of addedAttachmentIds) {
            try { await TaskTrackerAttachments.remove(id); } catch (_) { /* Best-effort rollback. */ }
          }
        }
        setError(error.message || "Could not save this task. Please try again.");
      } finally {
        if (submit.isConnected) { submit.disabled = false; submit.innerHTML = 'Save task <span>→</span>'; }
      }
    });
    $("close-modal").addEventListener("click", close);
    $("cancel-task").addEventListener("click", close);
    $("task-manage-categories").addEventListener("click", () => { renderManager(); $("category-modal").hidden = false; });
    $("close-categories").addEventListener("click", closeCategoryManager);
    $("done-categories").addEventListener("click", closeCategoryManager);
    $("category-modal").addEventListener("click", (event) => { if (event.target === $("category-modal")) closeCategoryManager(); });
    $("category-add-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const name = normalizeCategory($("new-category-name").value);
      if (!name) return;
      if (state.categories.some((item) => item.toLowerCase() === name.toLowerCase())) { setError("That category already exists."); return; }
      const previous = [...state.categories];
      state.categories.push(name);
      await state.handlers.onCategoriesChange?.({ type: "add", name, categories: [...state.categories] });
      $("new-category-name").value = "";
      renderCategoryChoices(); renderManager();
      $("new-category-name").focus();
    });
    $("category-manager-list").addEventListener("click", async (event) => {
      const rename = event.target.closest("[data-category-rename]");
      const remove = event.target.closest("[data-category-remove]");
      if (rename) {
        const index = Number(rename.dataset.categoryRename);
        const input = $("category-manager-list").querySelector(`[data-category-name="${index}"]`);
        const oldName = state.categories[index];
        const newName = normalizeCategory(input?.value);
        if (!newName) return showCategoryMessage("Category name cannot be empty.");
        if (newName !== oldName && state.categories.some((item) => item.toLowerCase() === newName.toLowerCase())) return showCategoryMessage("That category already exists.");
        if (newName === oldName) return showCategoryMessage("No changes to save.");
        state.categories[index] = newName;
        state.selected = state.selected.map((item) => item === oldName ? newName : item);
        await state.handlers.onCategoriesChange?.({ type: "rename", oldName, newName, categories: [...state.categories] });
        renderCategoryChoices(); renderManager();
      }
      if (remove) {
        const index = Number(remove.dataset.categoryRemove);
        const name = state.categories[index];
        const count = Number(state.handlers.getCategoryCounts?.()[name] || 0);
        if (!confirm(`Remove “${name}”? ${count} linked ${count === 1 ? "task will" : "tasks will"} be kept without this category.`)) return;
        state.categories.splice(index, 1);
        state.selected = state.selected.filter((item) => item !== name);
        await state.handlers.onCategoriesChange?.({ type: "remove", name, categories: [...state.categories] });
        renderCategoryChoices(); renderManager();
      }
    });
    $("task-attachments").addEventListener("change", (event) => addFiles([...event.target.files]));
    $("choose-attachments").addEventListener("click", () => $("task-attachments").click());
    $("task-attachment-list").addEventListener("click", (event) => {
      const button = event.target.closest("[data-remove-attachment]");
      if (!button) return;
      const id = button.dataset.removeAttachment;
      if (id.startsWith("pending-")) state.pendingFiles.splice(Number(id.slice(8)), 1);
      else state.removedIds.add(id);
      renderAttachments();
    });
    const drop = $("attachment-drop-zone");
    drop.addEventListener("dragover", (event) => { event.preventDefault(); drop.classList.add("dragover"); });
    drop.addEventListener("dragleave", () => drop.classList.remove("dragover"));
    drop.addEventListener("drop", (event) => { event.preventDefault(); drop.classList.remove("dragover"); addFiles([...event.dataTransfer.files]); });
    $("task-remarks").addEventListener("paste", (event) => {
      const files = [...(event.clipboardData?.files || [])];
      if (files.length) { event.preventDefault(); addFiles(files); }
    });
    $("delete-task-modal").addEventListener("click", async () => {
      if (!state.task) return;
      if (!confirm(`Delete “${state.task.title}”? This cannot be undone.`)) return;
      const taskId = state.task.id;
      const deleteButton = $("delete-task-modal");
      deleteButton.disabled = true;
      try {
        await state.handlers.onDelete?.(taskId);
        await TaskTrackerAttachments.removeForTask(taskId);
        close();
      } catch (error) {
        deleteButton.disabled = false;
        setError(error.message || "Could not delete this task. Please try again.");
      }
    });
    $("task-modal").addEventListener("click", (event) => { if (event.target === $("task-modal")) close(); });
  }
  function addFiles(files) {
    let totalSize = (state.task?.attachments || []).filter((item) => !state.removedIds.has(item.id)).reduce((sum, item) => sum + (Number(item.size) || 0), 0)
      + state.pendingFiles.reduce((sum, file) => sum + file.size, 0);
    for (const file of files) {
      if (file.size > 20 * 1024 * 1024) { setError(`${file.name} is larger than 20 MB.`); continue; }
      const activeCount = (state.task?.attachments || []).filter((item) => !state.removedIds.has(item.id)).length + state.pendingFiles.length;
      if (activeCount >= 10) { setError("You can attach up to 10 files to one task."); break; }
      if (state.pendingFiles.some((item) => item.name === file.name && item.size === file.size)) continue;
      if (totalSize + file.size > 100 * 1024 * 1024) { setError("Please keep attachments below 100 MB per task."); break; }
      state.pendingFiles.push(file);
      totalSize += file.size;
    }
    renderAttachments();
  }
  async function persistAttachments(taskId) {
    const kept = (state.task?.attachments || []).filter((item) => !state.removedIds.has(item.id));
    const added = [];
    try {
      for (const file of state.pendingFiles) added.push(await TaskTrackerAttachments.save(taskId, file));
      return { attachments: [...kept, ...added], added };
    } catch (error) {
      for (const item of added) {
        try { await TaskTrackerAttachments.remove(item.id); } catch (_) { /* Best-effort rollback. */ }
      }
      throw error;
    }
  }
  function normalizeCategory(name) { return String(name || "").trim().replace(/\s+/g, " ").slice(0, 40); }
  function showCategoryMessage(message) {
    let node = $("category-message");
    if (!node) { node = document.createElement("p"); node.id = "category-message"; node.className = "tt-category-message"; $("category-add-form").after(node); }
    node.textContent = message;
  }
  function closeCategoryManager() { if ($("category-modal")) $("category-modal").hidden = true; }
  function values() {
    return {
      id: $("task-id").value,
      title: $("task-title").value.trim(),
      categories: [...document.querySelectorAll('#task-category-options input[name="task-category"]:checked')].map((input) => input.value),
      frequency: $("task-frequency").value,
      reminderTime: $("task-reminder").value,
      startDate: $("task-start-date").value,
      remarks: $("task-remarks").value
    };
  }
  function buildTask(value, existing = null) {
    if (!value.title) return { error: "Enter a task name.", focus: "task-title" };
    if (!U().FREQUENCIES.includes(value.frequency)) return { error: "Choose a valid reminder frequency.", focus: "task-frequency" };
    if (!U().parseDate(value.startDate)) return { error: "Choose a valid start date.", focus: "task-start-date" };
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value.reminderTime || "")) return { error: "Choose a valid reminder time.", focus: "task-reminder" };
    const sameStart = existing && U().taskDate(existing) === value.startDate;
    const date = U().parseDate(value.startDate);
    const categories = [...new Set(value.categories.map((name) => name.trim()).filter(Boolean))];
    const task = {
      ...existing,
      id: existing?.id || `task-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      title: value.title,
      categories,
      brands: categories,
      brand: categories[0] || "",
      frequency: value.frequency,
      reminderTime: value.reminderTime,
      startDate: value.startDate,
      dueDate: value.startDate,
      reminderEnabled: true,
      remarks: String(value.remarks || ""),
      notes: String(value.remarks || ""),
      monthlyDay: sameStart && existing?.monthlyDay ? existing.monthlyDay : date.getDate(),
      yearlyMonth: sameStart && existing?.yearlyMonth ? existing.yearlyMonth : date.getMonth() + 1,
      yearlyDay: sameStart && existing?.yearlyDay ? existing.yearlyDay : date.getDate(),
      status: existing?.status === "done" ? "done" : "pending",
      attachments: (existing?.attachments || []).filter((file) => !state.removedIds.has(file.id)),
      completionHistory: Array.isArray(existing?.completionHistory) ? existing.completionHistory : [],
      completedCount: Number(existing?.completedCount) || 0,
      createdAt: existing?.createdAt || new Date().toISOString()
    };
    return { task, error: "" };
  }
  function setError(message) { const node = $("task-form-error"); if (node) node.textContent = message; }
  function close() { if ($("task-modal")) $("task-modal").hidden = true; closeCategoryManager(); }
  function isOpen() { return Boolean(($("task-modal") && !$("task-modal").hidden) || ($("category-modal") && !$("category-modal").hidden)); }
  function openCategories(options = {}) {
    open({ categories: options.categories || [], handlers: options.handlers || {} });
    $("task-modal").hidden = true;
    renderManager();
    $("category-modal").hidden = false;
    setTimeout(() => $("new-category-name")?.focus(), 30);
  }
  function setCategories(categories, selected = state.selected) {
    state.categories = [...categories];
    state.selected = selected.filter((item) => state.categories.includes(item));
    renderCategoryChoices();
  }
  function selectedCategories() { return [...document.querySelectorAll('#task-category-options input[name="task-category"]:checked')].map((input) => input.value); }
  window.TaskTrackerTaskForm = { open, openCategories, values, buildTask, setError, close, isOpen, setCategories, selectedCategories };
})();
