(() => {
  const U = window.TaskTrackerUtils;
  const $ = (id) => document.getElementById(id);
  const DEFAULT_CATEGORIES = [];
  let tasks = [];
  let categories = [...DEFAULT_CATEGORIES];
  let activeFilter = "all";
  let activeCategory = "all";
  let notificationsEnabled = true;
  let snoozeMinutes = 10;
  let toastTimer;

  const isActive = (task) => task.status !== "done";
  const taskDate = U.taskDate;
  const categoryNames = U.categoriesFor;
  const escape = U.escapeHTML;
  const sortTasks = (items) => [...items].sort((a, b) => {
    if (isActive(a) !== isActive(b)) return isActive(a) ? -1 : 1;
    const da = taskDate(a) || "9999-12-31";
    const db = taskDate(b) || "9999-12-31";
    if (da !== db) return da.localeCompare(db);
    return (a.reminderTime || "23:59").localeCompare(b.reminderTime || "23:59");
  });
  const categoryColor = (name) => {
    const palette = ["#e68a66", "#698bd0", "#429884", "#9678be", "#bf9255", "#4c9caf"];
    let hash = 0; for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    return palette[hash % palette.length];
  };
  const categoryTags = (task) => categoryNames(task).length ? categoryNames(task).map((name) => `<span class="category-tag" style="--tag-color:${categoryColor(name)}">${escape(name)}</span>`).join("") : `<span class="category-tag uncategorised">Uncategorised</span>`;
  const dueText = (task) => {
    const value = taskDate(task); if (!value) return "No start date";
    const diff = Math.round((U.parseDate(value) - U.parseDate(U.localDate())) / 86400000);
    if (diff < 0) return `${Math.abs(diff)}d overdue`;
    if (diff === 0) return "Today";
    if (diff === 1) return "Tomorrow";
    return U.formatDate(value, { day: "numeric", month: "short", year: "numeric" });
  };
  const timeText = (time) => {
    const [h, m] = (time || "10:00").split(":").map(Number);
    const date = new Date(); date.setHours(h, m, 0, 0);
    return date.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
  };

  async function load() {
    await window.TaskTrackerPrivacyNotice.ensureConsent();
    const saved = await chrome.storage.local.get({ tasks: [], categories: null, brands: null, notificationsEnabled: true, snoozeMinutes: 10 });
    const sourceCategories = Array.isArray(saved.categories) ? saved.categories : saved.brands;
    categories = Array.isArray(sourceCategories) ? [...new Set(sourceCategories.filter((item) => typeof item === "string" && item.trim()).map((item) => item.trim()))] : [...DEFAULT_CATEGORIES];
    tasks = Array.isArray(saved.tasks) ? saved.tasks.map(U.normalizeTask) : [];
    for (const task of tasks) for (const name of categoryNames(task)) if (!categories.includes(name)) categories.push(name);
    notificationsEnabled = saved.notificationsEnabled !== false;
    snoozeMinutes = [5, 10, 15, 30].includes(Number(saved.snoozeMinutes)) ? Number(saved.snoozeMinutes) : 10;
    await persist();
    $("notifications-toggle").checked = notificationsEnabled;
    $("snooze-select").value = String(snoozeMinutes);
    render();
    await sendBackground({ type: "RESCHEDULE_ALL" });
    const params = new URLSearchParams(location.search);
    const editId = params.get("editTask");
    if (editId) {
      const task = tasks.find((item) => item.id === editId);
      if (task) openTask(task);
    } else if (params.get("addTask") === "1") openTask();
  }

  async function persist() {
    await chrome.storage.local.set({ tasks, categories, brands: categories, notificationsEnabled, snoozeMinutes });
  }
  async function sendBackground(message) {
    try { return await chrome.runtime.sendMessage(message); } catch (error) { console.warn(error); return null; }
  }
  function showToast(message) {
    const node = $("toast"); node.textContent = message; node.classList.add("visible");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => node.classList.remove("visible"), 2600);
  }
  function view(name) {
    const settings = name === "settings";
    $("view-tasks").hidden = settings;
    $("view-settings").hidden = !settings;
    document.querySelectorAll("[data-view]").forEach((button) => button.classList.toggle("active", button.dataset.view === name));
    $("current-page-label").textContent = settings ? "Settings" : "Tasks";
    $("add-task-btn").hidden = settings;
  }
  function render() {
    renderCategoryFilter(); renderTasks(); renderSettingsCategories();
    const openCount = tasks.filter(isActive).length;
    $("nav-task-count").textContent = String(openCount);
    $("count-all").textContent = String(tasks.length);
    $("count-open").textContent = String(openCount);
    $("count-done").textContent = String(tasks.length - openCount);
  }
  function renderCategoryFilter() {
    const select = $("category-filter");
    select.innerHTML = `<option value="all">All categories</option>${categories.map((name) => `<option value="${escape(name)}">${escape(name)}</option>`).join("")}`;
    select.value = categories.includes(activeCategory) ? activeCategory : "all";
    activeCategory = select.value;
  }
  function renderSettingsCategories() {
    $("settings-category-list").innerHTML = categories.length ? categories.map((name) => `<span class="settings-category-pill" style="--tag-color:${categoryColor(name)}"><i></i>${escape(name)}</span>`).join("") : `<span class="settings-empty">No categories added yet.</span>`;
  }
  function taskCard(task) {
    const done = task.status === "done";
    const date = taskDate(task);
    const overdue = !done && date && date < U.localDate();
    const remarks = String(task.remarks || "").trim();
    const attachments = Array.isArray(task.attachments) ? task.attachments : [];
    const completedOn = task.lastCompletedAt ? new Date(task.lastCompletedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";
    const dateLabel = done ? (completedOn ? `Finished ${completedOn}` : "Finished") : `${dueText(task)} · ${timeText(task.reminderTime)}`;
    return `<article class="task-card ${done ? "is-done" : ""} ${overdue ? "is-overdue" : ""}">
      <button class="task-check ${done ? "checked" : ""}" type="button" data-action="${done ? "reopen" : "complete"}" data-id="${escape(task.id)}" aria-label="${done ? "Reopen" : "Mark done"} ${escape(task.title)}" title="${done ? "Reopen task" : "Mark task done"}"><span class="task-check-icon" aria-hidden="true">${done ? "✓" : "○"}</span><span>${done ? "Reopen" : "Mark done"}</span></button>
      <div class="task-card-main"><div class="task-card-title-row"><h2>${escape(task.title)}</h2><div class="task-card-state"><span class="task-status-pill ${done ? "is-completed" : "is-pending"}">${done ? "Completed" : "Pending"}</span><span class="task-date ${overdue ? "overdue" : ""}">${escape(dateLabel)}</span></div></div>
        <div class="task-card-meta">${categoryTags(task)}<span class="repeat-tag">↻ ${escape(U.frequencyLabel(task.frequency))}</span></div>
        ${remarks ? `<p class="task-remarks">${U.linkify(remarks)}</p>` : ""}
        ${attachments.length ? `<div class="task-attachments">${attachments.map((file) => `<button type="button" class="attachment-link" data-open-attachment="${escape(file.id)}">↗ ${escape(file.name)}</button>`).join("")}</div>` : ""}
      </div>
      <div class="task-card-actions"><button type="button" class="edit-task-button" data-action="edit" data-id="${escape(task.id)}">Edit</button><button type="button" class="delete-task-button" data-action="delete" data-id="${escape(task.id)}" aria-label="Delete ${escape(task.title)}" title="Delete task">×</button></div>
    </article>`;
  }
  function renderTasks() {
    const query = $("task-search").value.trim().toLowerCase();
    let visible = sortTasks(tasks.filter((task) => {
      if (activeFilter === "open" && !isActive(task)) return false;
      if (activeFilter === "done" && isActive(task)) return false;
      if (activeCategory !== "all" && !categoryNames(task).includes(activeCategory)) return false;
      const haystack = `${task.title} ${categoryNames(task).join(" ")} ${task.remarks || ""} ${task.attachments?.map((file) => file.name).join(" ") || ""}`.toLowerCase();
      return !query || haystack.includes(query);
    }));
    $("task-list").innerHTML = visible.map(taskCard).join("");
    $("task-list").hidden = visible.length === 0;
    $("empty-state").hidden = visible.length !== 0;
    const label = activeFilter === "open" ? "Pending tasks" : activeFilter === "done" ? "Completed tasks" : "All tasks";
    $("task-result-label").textContent = `${visible.length} ${visible.length === 1 ? "task" : "tasks"} · ${label}`;
    document.querySelectorAll("[data-filter]").forEach((button) => button.classList.toggle("active", button.dataset.filter === activeFilter));
  }

  function getCategoryCounts() {
    const result = {};
    for (const category of categories) result[category] = tasks.filter((task) => categoryNames(task).includes(category)).length;
    return result;
  }
  function openCategoryManager() {
    TaskTrackerTaskForm.openCategories({ categories, handlers: categoryHandlers() });
  }
  function categoryHandlers() {
    return {
      getCategoryCounts,
      onCategoriesChange: async (change) => {
        categories = [...change.categories];
        if (change.type === "rename") {
          tasks = tasks.map((task) => {
            const names = categoryNames(task).map((name) => name === change.oldName ? change.newName : name);
            const unique = [...new Set(names)];
            return { ...task, categories: unique, brands: unique, brand: unique[0] || "" };
          });
        }
        if (change.type === "remove") {
          tasks = tasks.map((task) => {
            const names = categoryNames(task).filter((name) => name !== change.name);
            return { ...task, categories: names, brands: names, brand: names[0] || "" };
          });
        }
        await persist();
        render();
      }
    };
  }
  function openTask(task = null) {
    TaskTrackerTaskForm.open({
      categories,
      task,
      startDate: U.localDate(),
      handlers: {
        ...categoryHandlers(),
        onSave: async (updated) => {
          const normal = U.normalizeTask(updated);
          const index = tasks.findIndex((item) => item.id === normal.id);
          if (index >= 0) tasks[index] = normal; else tasks.push(normal);
          await persist();
          await sendBackground({ type: "SCHEDULE_TASK", taskId: normal.id, task: normal });
          render(); showToast(index >= 0 ? "Task updated." : "Task added.");
          return true;
        },
        onDelete: async (id) => {
          tasks = tasks.filter((task) => task.id !== id);
          await persist(); await sendBackground({ type: "SCHEDULE_TASK", taskId: id, task: null });
          render(); showToast("Task deleted.");
        }
      }
    });
  }
  async function handleAction(action, id) {
    const task = tasks.find((item) => item.id === id);
    if (!task) return;
    if (action === "edit") return openTask(task);
    if (action === "delete") {
      if (!confirm(`Delete “${task.title}”? This cannot be undone.`)) return;
      tasks = tasks.filter((item) => item.id !== id);
      await persist();
      await sendBackground({ type: "SCHEDULE_TASK", taskId: id, task: null });
      try { await TaskTrackerAttachments.removeForTask(id); }
      catch (cleanupError) { console.warn("Deleted-task attachments could not be fully cleaned up:", cleanupError); }
      render(); showToast("Task deleted."); return;
    }
    if (action === "complete") {
      await sendBackground({ type: "COMPLETE_TASK", taskId: id });
      await reloadTasks(); showToast("Task updated."); return;
    }
    if (action === "reopen") {
      task.status = "pending";
      await persist(); await sendBackground({ type: "SCHEDULE_TASK", taskId: id, task });
      render(); showToast("Task reopened.");
    }
  }
  async function reloadTasks() {
    const saved = await chrome.storage.local.get({ tasks: [] });
    tasks = (saved.tasks || []).map(U.normalizeTask); render();
  }

  async function exportBackup() {
    const media = await TaskTrackerAttachments.exportAll();
    const backup = { app: "Task Tracker", version: 6, exportedAt: new Date().toISOString(), tasks, categories, brands: categories, notificationsEnabled, snoozeMinutes, media };
    const blob = new Blob([JSON.stringify(backup)], { type: "application/json" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a");
    a.href = url; a.download = `task-tracker-backup-${U.localDate()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    showToast("Backup exported, including attachments.");
  }
  async function importBackup(file) {
    try {
      const data = JSON.parse(await file.text());
      if (!data || !Array.isArray(data.tasks)) throw new Error("This is not a valid Task Tracker backup.");
      const imported = data.tasks.map(U.normalizeTask);
      if (imported.some((task) => !task.title)) throw new Error("A task is missing its name. Nothing was changed.");
      const ids = new Set();
      for (const task of imported) {
        if (ids.has(task.id)) throw new Error("This backup contains duplicate task IDs. Your current data has not been changed.");
        ids.add(task.id);
      }
      const incomingCats = Array.isArray(data.categories) ? data.categories : data.brands;
      const nextCategories = Array.isArray(incomingCats) ? [...new Set(incomingCats.filter((item) => typeof item === "string" && item.trim()).map((item) => item.trim()))] : [...DEFAULT_CATEGORIES];
      for (const task of imported) for (const category of categoryNames(task)) if (!nextCategories.includes(category)) nextCategories.push(category);
      const importedTaskIds = new Set(imported.map((task) => task.id));
      const mediaRecords = data.media || [];
      if (!Array.isArray(mediaRecords)) throw new Error("The backup attachment list is invalid. Your current data has not been changed.");
      if (mediaRecords.some((item) => !importedTaskIds.has(String(item?.taskId || "")))) throw new Error("The backup contains an attachment for a task that is not included. Your current data has not been changed.");
      if (!confirm(`Replace your current data with ${imported.length} tasks and ${nextCategories.length} categories?`)) return;
      await TaskTrackerAttachments.importAll(mediaRecords);
      tasks = imported; categories = nextCategories;
      notificationsEnabled = data.notificationsEnabled !== false;
      snoozeMinutes = [5, 10, 15, 30].includes(Number(data.snoozeMinutes)) ? Number(data.snoozeMinutes) : 10;
      await persist(); $("notifications-toggle").checked = notificationsEnabled; $("snooze-select").value = String(snoozeMinutes);
      await sendBackground({ type: "RESCHEDULE_ALL" }); render(); showToast("Backup restored.");
    } catch (error) { alert(error.message || "Could not restore this backup."); }
    $("import-file").value = "";
  }

  document.addEventListener("click", async (event) => {
    const action = event.target.closest("[data-action]");
    if (action) await handleAction(action.dataset.action, action.dataset.id);
    const attachment = event.target.closest("[data-open-attachment]");
    if (attachment) {
      try { await TaskTrackerAttachments.open(attachment.dataset.openAttachment); }
      catch (error) { showToast(error.message); }
    }
    const viewButton = event.target.closest("[data-view]");
    if (viewButton) {
      const settings = viewButton.dataset.view === "settings";
      view(settings ? "settings" : "tasks");
    }
  });
  $("add-task-btn").addEventListener("click", () => openTask());
  $("empty-add-task").addEventListener("click", () => openTask());
  $("task-search").addEventListener("input", renderTasks);
  $("category-filter").addEventListener("change", (event) => { activeCategory = event.target.value; renderTasks(); });
  document.querySelectorAll("[data-filter]").forEach((button) => button.addEventListener("click", () => { activeFilter = button.dataset.filter; renderTasks(); }));
  $("notifications-toggle").addEventListener("change", async (event) => {
    notificationsEnabled = event.target.checked; await persist(); await sendBackground({ type: "RESCHEDULE_ALL" });
    $("notification-status").textContent = notificationsEnabled ? "Popup notifications are enabled." : "Popup notifications are paused.";
    showToast(notificationsEnabled ? "Notifications enabled." : "Notifications paused.");
  });
  $("snooze-select").addEventListener("change", async (event) => {
    snoozeMinutes = Number(event.target.value); await persist(); await sendBackground({ type: "SET_SNOOZE", minutes: snoozeMinutes });
    showToast(`Snooze set to ${snoozeMinutes} minutes.`);
  });
  $("test-notification").addEventListener("click", async () => {
    if (!notificationsEnabled) { showToast("Turn on popup notifications first."); return; }
    const result = await sendBackground({ type: "TEST_NOTIFICATION" });
    showToast(result?.ok ? "Test notification sent." : "Could not send a test notification.");
  });
  $("manage-categories").addEventListener("click", openCategoryManager);
  $("export-btn").addEventListener("click", exportBackup);
  $("import-btn").addEventListener("click", () => $("import-file").click());
  $("import-file").addEventListener("change", (event) => { const file = event.target.files?.[0]; if (file) importBackup(file); });
  document.addEventListener("keydown", (event) => {
    const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
    if (!typing && event.key.toLowerCase() === "n") { event.preventDefault(); openTask(); }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); $("task-search").focus(); }
    if (event.key === "Escape" && TaskTrackerTaskForm.isOpen()) TaskTrackerTaskForm.close();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.tasks) tasks = (changes.tasks.newValue || []).map(U.normalizeTask);
    if (changes.categories || changes.brands) categories = changes.categories?.newValue || changes.brands?.newValue || [];
    if (changes.notificationsEnabled) { notificationsEnabled = changes.notificationsEnabled.newValue !== false; $("notifications-toggle").checked = notificationsEnabled; }
    if (changes.snoozeMinutes) { snoozeMinutes = Number(changes.snoozeMinutes.newValue) || 10; $("snooze-select").value = String(snoozeMinutes); }
    render();
  });
  view("tasks"); load().catch((error) => { console.error(error); showToast("Could not load your tasks."); });
})();
