(() => {
  const FREQUENCIES = ["once", "daily", "weekly", "monthly", "quarterly", "yearly"];
  const pad = (v) => String(v).padStart(2, "0");
  const localDate = (date = new Date()) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const parseDate = (value) => {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const [y, m, d] = value.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? date : null;
  };
  const taskDate = (task) => task?.startDate || task?.dueDate || "";
  const categoriesFor = (task) => {
    const names = Array.isArray(task?.categories) ? task.categories : (Array.isArray(task?.brands) ? task.brands : (task?.brand ? [task.brand] : []));
    return [...new Set(names.filter((name) => typeof name === "string" && name.trim()).map((name) => name.trim()))];
  };
  const normalizeTask = (task = {}) => {
    const sourceDate = taskDate(task);
    const validDate = parseDate(sourceDate) ? sourceDate : "";
    const frequency = FREQUENCIES.includes(task.frequency) ? task.frequency : "once";
    const [year, month, day] = validDate ? validDate.split("-").map(Number) : [null, null, null];
    const categories = categoriesFor(task);
    const time = typeof task.reminderTime === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(task.reminderTime) ? task.reminderTime : "10:00";
    const remarks = String(task.remarks ?? task.notes ?? "");
    return {
      ...task,
      id: String(task.id || `task-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`),
      title: String(task.title || "").trim(),
      categories,
      brands: categories,
      brand: categories[0] || "",
      frequency,
      startDate: validDate,
      dueDate: validDate,
      reminderTime: time,
      reminderEnabled: task.reminderEnabled !== false,
      remarks,
      notes: remarks,
      monthlyDay: Number.isInteger(Number(task.monthlyDay)) && Number(task.monthlyDay) >= 1 && Number(task.monthlyDay) <= 31 ? Number(task.monthlyDay) : day,
      yearlyMonth: Number.isInteger(Number(task.yearlyMonth)) && Number(task.yearlyMonth) >= 1 && Number(task.yearlyMonth) <= 12 ? Number(task.yearlyMonth) : month,
      yearlyDay: Number.isInteger(Number(task.yearlyDay)) && Number(task.yearlyDay) >= 1 && Number(task.yearlyDay) <= 31 ? Number(task.yearlyDay) : day,
      status: task.status === "done" ? "done" : "pending",
      attachments: Array.isArray(task.attachments) ? task.attachments.filter((file) => file && file.id && file.name).map((file) => ({ id: String(file.id), name: String(file.name), type: String(file.type || "application/octet-stream"), size: Number(file.size) || 0 })) : [],
      completionHistory: Array.isArray(task.completionHistory) ? task.completionHistory : (task.lastCompletedAt ? [task.lastCompletedAt] : []),
      completedCount: Number(task.completedCount) || 0,
      createdAt: task.createdAt || new Date().toISOString()
    };
  };
  const lastDayOfMonth = (year, monthIndex) => new Date(year, monthIndex + 1, 0).getDate();
  const addMonthsPreservingDay = (date, months, preferredDay) => {
    const targetFirst = new Date(date.getFullYear(), date.getMonth() + months, 1);
    const day = Math.min(preferredDay || date.getDate(), lastDayOfMonth(targetFirst.getFullYear(), targetFirst.getMonth()));
    targetFirst.setDate(day);
    return targetFirst;
  };
  const addYearsPreservingMonthDay = (date, preferredMonth, preferredDay) => {
    const year = date.getFullYear() + 1;
    const monthIndex = (preferredMonth || (date.getMonth() + 1)) - 1;
    const day = Math.min(preferredDay || date.getDate(), lastDayOfMonth(year, monthIndex));
    return new Date(year, monthIndex, day);
  };
  const nextOccurrence = (rawTask) => {
    const task = normalizeTask(rawTask);
    if (task.frequency === "once") return null;
    const anchor = parseDate(task.startDate);
    if (!anchor) return null;
    const monthlyDay = task.monthlyDay || anchor.getDate();
    const yearlyMonth = task.yearlyMonth || (anchor.getMonth() + 1);
    const yearlyDay = task.yearlyDay || anchor.getDate();
    let next = new Date(anchor);
    const step = (date) => {
      if (task.frequency === "daily") { const d = new Date(date); d.setDate(d.getDate() + 1); return d; }
      if (task.frequency === "weekly") { const d = new Date(date); d.setDate(d.getDate() + 7); return d; }
      if (task.frequency === "monthly") return addMonthsPreservingDay(date, 1, monthlyDay);
      if (task.frequency === "quarterly") return addMonthsPreservingDay(date, 3, monthlyDay);
      if (task.frequency === "yearly") return addYearsPreservingMonthDay(date, yearlyMonth, yearlyDay);
      return null;
    };
    next = step(next);
    const today = parseDate(localDate());
    let guard = 0;
    while (next && next <= today && guard < 500) { next = step(next); guard += 1; }
    return next ? localDate(next) : null;
  };
  const frequencyLabel = (value) => ({ once: "Once", daily: "Daily", weekly: "Weekly", monthly: "Monthly", quarterly: "Quarterly", yearly: "Yearly" }[value] || "Once");
  const formatDate = (value, options = { day: "numeric", month: "short", year: "numeric" }) => {
    const date = parseDate(value);
    return date ? date.toLocaleDateString("en-IN", options) : "No date";
  };
  const escapeHTML = (value = "") => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  const linkify = (value = "") => {
    const text = escapeHTML(value);
    return text.replace(/(https?:\/\/[^\s<]+)/gi, (url) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`).replace(/\n/g, "<br>");
  };
  self.TaskTrackerUtils = { FREQUENCIES, localDate, parseDate, taskDate, categoriesFor, normalizeTask, nextOccurrence, frequencyLabel, formatDate, escapeHTML, linkify };
})();
