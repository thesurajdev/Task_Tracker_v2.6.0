(() => {
  const CONSENT_KEY = "taskTrackerPrivacyDisclosureV1";
  let gatePromise;

  async function ensureConsent() {
    const stored = await chrome.storage.local.get({ [CONSENT_KEY]: null });
    if (stored[CONSENT_KEY]?.accepted === true) return true;
    if (gatePromise) return gatePromise;

    gatePromise = new Promise((resolve) => {
      const overlay = document.createElement("div");
      overlay.className = "tt-privacy-gate";
      overlay.setAttribute("role", "presentation");
      overlay.innerHTML = `
        <section class="tt-privacy-card" role="dialog" aria-modal="true" aria-labelledby="tt-privacy-title">
          <div class="tt-privacy-mark" aria-hidden="true">✓</div>
          <p class="tt-privacy-eyebrow">YOUR DATA, YOUR DEVICE</p>
          <h1 id="tt-privacy-title">A quick privacy note</h1>
          <p class="tt-privacy-intro">Task Tracker saves the information you add so it can show your tasks and send reminders.</p>
          <ul>
            <li>Task names, categories, reminder schedules, remarks and attachments are stored locally in this Chrome profile.</li>
            <li>Task content and attachments are not sent to Suraj Dev or a Task Tracker server, and are not sold or shared by this extension.</li>
            <li>Chrome notifications may display a task title and reminder details on your device.</li>
            <li>Backups you export include task information and attachments. Keep backup files somewhere private.</li>
          </ul>
          <p class="tt-privacy-caution">Your browser storage is not a separate encrypted password vault. Do not store passwords, authentication codes or highly sensitive information here.</p>
          <a class="tt-privacy-link" href="privacy.html" target="_blank" rel="noopener noreferrer">Read the privacy policy</a>
          <button class="tt-privacy-accept" type="button">I understand — continue</button>
          <p class="tt-privacy-footnote">You can review this information anytime from the Privacy link in Task Tracker.</p>
        </section>`;
      document.body.appendChild(overlay);
      const accept = overlay.querySelector(".tt-privacy-accept");
      accept.addEventListener("click", async () => {
        accept.disabled = true;
        try {
          await chrome.storage.local.set({
            [CONSENT_KEY]: {
              accepted: true,
              disclosureVersion: 1,
              acceptedAt: new Date().toISOString()
            }
          });
          overlay.remove();
          resolve(true);
        } catch (error) {
          accept.disabled = false;
          const footnote = overlay.querySelector(".tt-privacy-footnote");
          footnote.textContent = "Could not save your choice. Please try again.";
        }
      });
      accept.focus();
    });
    try { return await gatePromise; }
    finally { gatePromise = null; }
  }

  self.TaskTrackerPrivacyNotice = { ensureConsent };
})();
