TASK TRACKER — CHROME EXTENSION — VERSION 2.6.0

SINGLE PURPOSE
Task Tracker is a personal task and reminder manager. Create tasks, organise them with categories, set recurring reminders and review today's and upcoming tasks from Chrome's New Tab page.

INSTALL FOR TESTING
1. Extract the release ZIP to a permanent folder.
2. Open chrome://extensions in Google Chrome.
3. Turn on Developer mode.
4. Select Load unpacked and choose the folder containing manifest.json.
5. Open a new tab. Task Tracker will appear as your New Tab page.

TASK FORM (SHARED BY NEW TAB AND DASHBOARD)
1. Task Name
2. Task Category (optional; multiple categories supported)
3. Reminder: Daily, Weekly, Monthly, Quarterly, Yearly or Once
4. Reminder Time
5. Start Date
6. Remarks: text, numbers and URLs, with optional file attachments
7. Delete task (available while editing an existing task)

ATTACHMENTS
Attachments are stored locally in IndexedDB in the extension's browser profile. Up to 10 files can be attached to each task, with a 20 MB per-file limit and 100 MB aggregate per-task limit. Browser/device storage limits may be lower. Common raster images, audio/video formats and PDFs can be previewed; SVG and other file types are downloaded instead of opened as active previews. Export backup includes attached files.

NEW TAB
The New Tab page displays overdue and due-today tasks in Today, and future-dated active tasks in Upcoming. You can mark tasks done or edit them directly. Each task panel scrolls independently so a longer list does not make the whole page excessively tall. Chrome's native address bar and the user's chosen search provider are unchanged.

DASHBOARD
The dashboard displays all tasks and supports add, edit, complete, reopen, delete, search and category filtering. Settings allow desktop popup notifications to be enabled or paused, snooze duration to be changed, a test notification to be sent and categories to be managed.

REMINDER BEHAVIOUR
Chrome alarms schedule notifications using the device's local time. Notifications include Mark done and Snooze actions. Recurring tasks advance to their next occurrence when marked done. Monthly, quarterly and yearly schedules preserve the original calendar day as far as the target month/year permits. Chrome alarms do not wake a sleeping computer; missed alarms may be delivered after Chrome/device resumes, depending on browser and operating-system state.

DATA & PRIVACY
Task names, categories, reminder schedules, remarks, attachments and app settings stay in local Chrome extension storage (chrome.storage.local and IndexedDB). The extension does not send task content or attachments to a Task Tracker server, analytics service or advertising service. The extension does not read browsing history or inspect the contents of visited tabs. The privacy policy is available from the Privacy link in the extension. Export backups contain task data and attachments; keep them somewhere private. Do not store passwords, authentication codes or highly sensitive secrets in Task Tracker.

DATA MIGRATION
To update an existing unpacked installation, back up first, replace files in the same extension folder and click Reload at chrome://extensions. Keep the same folder and extension installation to preserve local storage. Removing the extension or clearing its data can remove local tasks and attachments.

PERMISSIONS
- storage: save tasks, categories, preferences and consent state locally.
- alarms: schedule task reminders and snoozes.
- notifications: display reminder popups and provide Mark done/Snooze actions.
- New Tab override: display the Task Tracker daily task view when a new tab opens.

DEVELOPER
Suraj Dev — https://surajdev.com
Contact: hello@surajdev.com
