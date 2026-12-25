importScripts("task-utils.js");

const U = self.TaskTrackerUtils;
const TASK_ALARM_PREFIX = "task-tracker-reminder-";
const SNOOZE_ALARM_PREFIX = "task-tracker-snooze-";
const NOTIFICATION_PREFIX = "task-tracker-notification-";
const LEGACY_TASK_PREFIX = "brand-task-";
const LEGACY_SNOOZE_PREFIX = "brand-task-snooze-";
const LEGACY_NOTIFICATION_PREFIX = "brandflow-reminder-";

chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html") }));
chrome.runtime.onStartup.addListener(() => { rescheduleAll().catch(console.error); });
chrome.runtime.onInstalled.addListener(() => { rescheduleAll().catch(console.error); });

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name.startsWith(SNOOZE_ALARM_PREFIX)) {
    const taskId = alarm.name.slice(SNOOZE_ALARM_PREFIX.length);
    const task = await getTask(taskId);
    const { snoozes = {}, notificationsEnabled = true } = await chrome.storage.local.get({ snoozes: {}, notificationsEnabled: true });
    delete snoozes[taskId];
    await chrome.storage.local.set({ snoozes });
    if (notificationsEnabled && task && task.status !== "done") await showReminderNotification(task, true);
    return;
  }
  if (!alarm.name.startsWith(TASK_ALARM_PREFIX)) return;
  const taskId = alarm.name.slice(TASK_ALARM_PREFIX.length);
  const { notificationsEnabled = true } = await chrome.storage.local.get({ notificationsEnabled: true });
  if (!notificationsEnabled) return;
  const task = await getTask(taskId);
  if (!task || task.status === "done") return;
  await showReminderNotification(task, false);
});

chrome.notifications.onButtonClicked.addListener(async (notificationId, buttonIndex) => {
  const prefix = notificationId.startsWith(NOTIFICATION_PREFIX) ? NOTIFICATION_PREFIX : notificationId.startsWith(LEGACY_NOTIFICATION_PREFIX) ? LEGACY_NOTIFICATION_PREFIX : "";
  if (!prefix) return;
  const taskId = notificationId.slice(prefix.length);
  if (buttonIndex === 0) {
    await chrome.notifications.clear(notificationId);
    await completeTask(taskId);
  } else if (buttonIndex === 1) {
    await chrome.notifications.clear(notificationId);
    const { snoozes = {}, snoozeMinutes = 10 } = await chrome.storage.local.get({ snoozes: {}, snoozeMinutes: 10 });
    const snoozedUntil = Date.now() + Number(snoozeMinutes) * 60 * 1000;
    snoozes[taskId] = snoozedUntil;
    await chrome.storage.local.set({ snoozes });
    await chrome.alarms.clear(`${SNOOZE_ALARM_PREFIX}${taskId}`);
    chrome.alarms.create(`${SNOOZE_ALARM_PREFIX}${taskId}`, { when: snoozedUntil });
  }
});

chrome.notifications.onClicked.addListener((notificationId) => {
  const prefix = notificationId.startsWith(NOTIFICATION_PREFIX) ? NOTIFICATION_PREFIX : notificationId.startsWith(LEGACY_NOTIFICATION_PREFIX) ? LEGACY_NOTIFICATION_PREFIX : "";
  if (!prefix) return;
  const taskId = notificationId.slice(prefix.length);
  chrome.tabs.create({ url: chrome.runtime.getURL(`dashboard.html?editTask=${encodeURIComponent(taskId)}`) });
});

async function getTask(taskId) {
  const { tasks = [] } = await chrome.storage.local.get({ tasks: [] });
  const task = tasks.find((item) => item.id === taskId);
  return task ? U.normalizeTask(task) : null;
}

async function showReminderNotification(task, isSnooze = false) {
  const date = U.taskDate(task);
  const categories = U.categoriesFor(task);
  const categoryText = categories.length ? `${categories.join(", ")} · ` : "";
  const dateText = date ? U.formatDate(date, { weekday: "short", day: "numeric", month: "short" }) : "Today";
  const body = `${categoryText}${dateText} at ${task.reminderTime || "10:00"}`;
  try {
    await chrome.notifications.create(`${NOTIFICATION_PREFIX}${task.id}`, {
      type: "basic",
      iconUrl: chrome.runtime.getURL("icons/icon128.png"),
      title: `${isSnooze ? "Reminder again" : "Task reminder"}: ${task.title}`.slice(0, 240),
      message: body.slice(0, 240),
      priority: 2,
      requireInteraction: true,
      buttons: [{ title: "Mark done" }, { title: `Snooze ${await getSnoozeMinutes()} min` }]
    });
  } catch (error) {
    console.warn("Task Tracker notification could not be displayed:", error);
  }
}

async function getSnoozeMinutes() {
  const { snoozeMinutes = 10 } = await chrome.storage.local.get({ snoozeMinutes: 10 });
  return [5, 10, 15, 30].includes(Number(snoozeMinutes)) ? Number(snoozeMinutes) : 10;
}

async function completeTask(taskId) {
  const { tasks = [] } = await chrome.storage.local.get({ tasks: [] });
  const index = tasks.findIndex((item) => item.id === taskId);
  if (index < 0 || tasks[index].status === "done") return null;
  const task = U.normalizeTask(tasks[index]);
  const completedAt = new Date().toISOString();
  task.lastCompletedAt = completedAt;
  task.completionHistory = Array.isArray(task.completionHistory) ? task.completionHistory : [];
  task.completionHistory.push(completedAt);
  task.completedCount = (Number(task.completedCount) || 0) + 1;
  const nextDate = U.nextOccurrence(task);
  if (nextDate) {
    task.startDate = nextDate;
    task.dueDate = nextDate;
    task.status = "pending";
  } else {
    task.status = "done";
  }
  tasks[index] = task;
  await chrome.storage.local.set({ tasks });
  await clearTaskAlarms(taskId);
  await chrome.notifications.clear(`${NOTIFICATION_PREFIX}${taskId}`);
  await chrome.notifications.clear(`${LEGACY_NOTIFICATION_PREFIX}${taskId}`);
  const { notificationsEnabled = true } = await chrome.storage.local.get({ notificationsEnabled: true });
  if (nextDate && notificationsEnabled) scheduleTaskReminder(task);
  return task;
}

async function clearTaskAlarms(taskId) {
  await Promise.all([
    chrome.alarms.clear(`${TASK_ALARM_PREFIX}${taskId}`),
    chrome.alarms.clear(`${SNOOZE_ALARM_PREFIX}${taskId}`),
    chrome.alarms.clear(`${LEGACY_TASK_PREFIX}${taskId}`),
    chrome.alarms.clear(`${LEGACY_SNOOZE_PREFIX}${taskId}`)
  ]);
  const { snoozes = {} } = await chrome.storage.local.get({ snoozes: {} });
  if (snoozes[taskId]) {
    delete snoozes[taskId];
    await chrome.storage.local.set({ snoozes });
  }
}

async function rescheduleAll() {
  const { tasks = [], snoozes = {}, notificationsEnabled = true } = await chrome.storage.local.get({ tasks: [], snoozes: {}, notificationsEnabled: true });
  const existing = await chrome.alarms.getAll();
  const alarmPrefixes = [TASK_ALARM_PREFIX, SNOOZE_ALARM_PREFIX, LEGACY_TASK_PREFIX, LEGACY_SNOOZE_PREFIX];
  await Promise.all(existing.filter((alarm) => alarmPrefixes.some((prefix) => alarm.name.startsWith(prefix))).map((alarm) => chrome.alarms.clear(alarm.name)));
  if (!notificationsEnabled) return;
  tasks.map(U.normalizeTask).forEach(scheduleTaskReminder);
  for (const [taskId, when] of Object.entries(snoozes)) {
    const task = tasks.find((item) => item.id === taskId);
    if (task && task.status !== "done" && Number(when) > Date.now()) chrome.alarms.create(`${SNOOZE_ALARM_PREFIX}${taskId}`, { when: Number(when) });
  }
}

function scheduleTaskReminder(rawTask) {
  const task = U.normalizeTask(rawTask);
  if (!task || task.status === "done" || !task.startDate) return;
  const when = new Date(`${task.startDate}T${task.reminderTime}:00`).getTime();
  if (!Number.isFinite(when) || when <= Date.now()) return;
  chrome.alarms.create(`${TASK_ALARM_PREFIX}${task.id}`, { when });
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    if (message?.type === "RESCHEDULE_ALL") {
      await rescheduleAll();
      return { ok: true };
    }
    if (message?.type === "SCHEDULE_TASK") {
      await clearTaskAlarms(message.taskId);
      await chrome.notifications.clear(`${NOTIFICATION_PREFIX}${message.taskId}`);
      await chrome.notifications.clear(`${LEGACY_NOTIFICATION_PREFIX}${message.taskId}`);
      const { notificationsEnabled = true } = await chrome.storage.local.get({ notificationsEnabled: true });
      if (notificationsEnabled && message.task && message.task.status !== "done") scheduleTaskReminder(message.task);
      return { ok: true };
    }
    if (message?.type === "COMPLETE_TASK") {
      const task = await completeTask(message.taskId);
      return { ok: Boolean(task), task };
    }
    if (message?.type === "TEST_NOTIFICATION") {
      await chrome.notifications.create(`${NOTIFICATION_PREFIX}test-${Date.now()}`, {
        type: "basic", iconUrl: chrome.runtime.getURL("icons/icon128.png"),
        title: "Task Tracker notification test", message: "Desktop notifications are working on this device.", priority: 2,
        buttons: [{ title: "Got it" }]
      });
      return { ok: true };
    }
    if (message?.type === "SET_SNOOZE") {
      const minutes = [5, 10, 15, 30].includes(Number(message.minutes)) ? Number(message.minutes) : 10;
      await chrome.storage.local.set({ snoozeMinutes: minutes });
      return { ok: true };
    }
    return { ok: false, error: "Unknown action." };
  })().then(sendResponse).catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
});
