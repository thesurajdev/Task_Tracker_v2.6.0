(() => {
  const U = window.TaskTrackerUtils;
  const $ = (id) => document.getElementById(id);
  let tasks = [];
  let categories = [];
  let notificationsEnabled = true;
  let toastTimer;
  const isOpen = (task) => task.status !== "done";
  const getDate = U.taskDate;
  const escape = U.escapeHTML;
  const sort = (list) => [...list].sort((a, b) => {
    const da = getDate(a) || "9999-12-31", db = getDate(b) || "9999-12-31";
    return da === db ? (a.reminderTime || "23:59").localeCompare(b.reminderTime || "23:59") : da.localeCompare(db);
  });
  const categoryTags = (task) => U.categoriesFor(task).length ? U.categoriesFor(task).map((name) => `<span class="newtab-category">${escape(name)}</span>`).join("") : `<span class="newtab-category uncategorised">Uncategorised</span>`;
  const formatTime = (time) => {
    const [hour, minute] = (time || "10:00").split(":").map(Number);
    const date = new Date(); date.setHours(hour, minute, 0, 0);
    return date.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
  };
  function updateClock() {
    const now = new Date();
    $("live-clock").textContent = now.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
    $("today-date").textContent = now.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  }
  function taskRow(task, overdue = false) {
    const date = getDate(task);
    const dateLabel = overdue ? "Overdue" : date === U.localDate() ? "Today" : U.formatDate(date, { weekday: "short", day: "numeric", month: "short" });
    return `<article class="newtab-task-row ${overdue ? "is-overdue" : ""}">
      <div class="task-row-time-wrap"><span class="task-row-time">${escape(formatTime(task.reminderTime))}</span><span class="task-row-time-caption">REMINDER</span></div>
      <div class="task-row-copy"><div class="task-row-title-line"><strong>${escape(task.title)}</strong><span class="task-status-pill is-pending">Pending</span></div><div class="task-row-meta">${categoryTags(task)}<span>${escape(dateLabel)}</span>${task.frequency !== "once" ? `<span>↻ ${escape(U.frequencyLabel(task.frequency))}</span>` : ""}${task.attachments?.length ? `<span>↗ ${task.attachments.length} file${task.attachments.length === 1 ? "" : "s"}</span>` : ""}</div>${task.remarks ? `<p class="task-row-remark">${U.linkify(String(task.remarks).slice(0,160))}</p>` : ""}</div>
      <div class="task-row-actions"><button class="mark-done-button" type="button" data-action="complete" data-id="${escape(task.id)}" title="Mark this task done" aria-label="Mark ${escape(task.title)} done"><span aria-hidden="true">✓</span> Mark done</button><button class="edit-task-button" type="button" data-action="edit" data-id="${escape(task.id)}" title="Edit task" aria-label="Edit ${escape(task.title)}">Edit</button></div>
    </article>`;
  }
  function render() {
    const today = U.localDate();
    const openTasks = sort(tasks.filter(isOpen).filter((task) => getDate(task)));
    const current = openTasks.filter((task) => getDate(task) <= today);
    const upcoming = openTasks.filter((task) => getDate(task) > today).slice(0, 12);
    $("today-list").innerHTML = current.length ? current.map((task) => taskRow(task, getDate(task) < today)).join("") : `<div class="list-empty"><span class="empty-check">✓</span><strong>All clear for today.</strong><small>No tasks due right now.</small></div>`;
    $("upcoming-list").innerHTML = upcoming.length ? upcoming.map((task) => taskRow(task)).join("") : `<div class="list-empty"><span class="empty-calendar">↗</span><strong>No upcoming tasks.</strong><small>Add a task when something new comes up.</small></div>`;
    $("today-count").textContent = `${current.length} ${current.length === 1 ? "task" : "tasks"}`;
    $("upcoming-count").textContent = `${upcoming.length} ${upcoming.length === 1 ? "task" : "tasks"}`;
    $("notification-note").textContent = notificationsEnabled ? "Desktop popup reminders are enabled." : "Desktop popup reminders are paused in Settings.";
  }
  function toast(message) {
    $("toast").textContent = message; $("toast").classList.add("visible");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => $("toast").classList.remove("visible"), 2400);
  }
  async function persist() { await chrome.storage.local.set({ tasks, categories, brands: categories }); }
  async function sendBackground(message) {
    try { return await chrome.runtime.sendMessage(message); } catch (error) { console.warn(error); return null; }
  }
  function categoryHandlers() {
    return {
      getCategoryCounts: () => Object.fromEntries(categories.map((name) => [name, tasks.filter((task) => U.categoriesFor(task).includes(name)).length])),
      onCategoriesChange: async (change) => {
        categories = [...change.categories];
        if (change.type === "rename") tasks = tasks.map((task) => { const list = U.categoriesFor(task).map((name) => name === change.oldName ? change.newName : name); return { ...task, categories: [...new Set(list)], brands: [...new Set(list)], brand: list[0] || "" }; });
        if (change.type === "remove") tasks = tasks.map((task) => { const list = U.categoriesFor(task).filter((name) => name !== change.name); return { ...task, categories: list, brands: list, brand: list[0] || "" }; });
        await persist(); render();
      }
    };
  }
  function openTask(task = null) {
    TaskTrackerTaskForm.open({ categories, task, startDate: U.localDate(), handlers: {
      ...categoryHandlers(),
      onSave: async (updated) => {
        const normal = U.normalizeTask(updated);
        const index = tasks.findIndex((item) => item.id === normal.id);
        if (index >= 0) tasks[index] = normal; else tasks.push(normal);
        await persist(); await sendBackground({ type: "SCHEDULE_TASK", taskId: normal.id, task: normal });
        render(); toast(index >= 0 ? "Task updated." : "Task added."); return true;
      },
      onDelete: async (id) => {
        tasks = tasks.filter((item) => item.id !== id); await persist();
        await sendBackground({ type: "SCHEDULE_TASK", taskId: id, task: null }); render(); toast("Task deleted.");
      }
    } });
  }
  async function completeTask(id) {
    const result = await sendBackground({ type: "COMPLETE_TASK", taskId: id });
    const saved = await chrome.storage.local.get({ tasks: [] });
    tasks = (saved.tasks || []).map(U.normalizeTask); render();
    toast(result?.task?.status === "done" ? "Task completed." : result?.task ? `Done. Next reminder: ${U.formatDate(getDate(result.task))}.` : "Task updated.");
  }
  async function load() {
    await window.TaskTrackerPrivacyNotice.ensureConsent();
    const saved = await chrome.storage.local.get({ tasks: [], categories: null, brands: [], notificationsEnabled: true });
    tasks = (saved.tasks || []).map(U.normalizeTask);
    const source = Array.isArray(saved.categories) ? saved.categories : saved.brands;
    categories = Array.isArray(source) ? [...new Set(source.filter((name) => typeof name === "string" && name.trim()).map((name) => name.trim()))] : [];
    for (const task of tasks) for (const name of U.categoriesFor(task)) if (!categories.includes(name)) categories.push(name);
    notificationsEnabled = saved.notificationsEnabled !== false;
    await persist(); render(); await sendBackground({ type: "RESCHEDULE_ALL" });
  }

  $("add-task-button").addEventListener("click", () => openTask());
  document.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-action]"); if (!button) return;
    if (button.dataset.action === "edit") { const task = tasks.find((item) => item.id === button.dataset.id); if (task) openTask(task); }
    if (button.dataset.action === "complete") await completeTask(button.dataset.id);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && TaskTrackerTaskForm.isOpen()) TaskTrackerTaskForm.close();
    const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
    if (!typing && event.key.toLowerCase() === "n" && !event.ctrlKey && !event.metaKey && !event.altKey) openTask();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.tasks) tasks = (changes.tasks.newValue || []).map(U.normalizeTask);
    if (changes.categories || changes.brands) categories = changes.categories?.newValue || changes.brands?.newValue || [];
    if (changes.notificationsEnabled) notificationsEnabled = changes.notificationsEnabled.newValue !== false;
    render();
  });

  updateClock(); setInterval(updateClock, 1000); load().catch((error) => { console.error(error); toast("Could not load your tasks."); });
})();
