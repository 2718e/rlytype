import { storage } from "@rlytype/storage";

export function initBackup(hasConfig: boolean) {
  const form = document.querySelector<HTMLFormElement>("#backup")!;
  const input = form.querySelector("input")!;
  const status = form.querySelector("output")!;
  const button = form.querySelector("button")!;
  const restore = form.querySelector<HTMLButtonElement>("#restore")!;
  const key = "rlytype.backupName";
  input.value = localStorage.getItem(key) || "";
  let last = "";
  function setBusy(value: boolean) {
    button.disabled = restore.disabled = input.disabled = value;
  }

  async function sync(force = false) {
    const username = input.value;
    if (
      button.disabled ||
      !username ||
      !input.validity.valid ||
      username !== localStorage.getItem(key)
    )
      return;
    setBusy(true);
    try {
      const config = await storage.loadConfig();
      if (!config) return;
      const patterns = await storage.loadAllPatternStats();
      const body = JSON.stringify({ username, config, patterns });
      if ((!force && body === last) || username !== input.value) return;
      status.value = "Saving…";
      const response = await fetch("/api/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        signal: AbortSignal.timeout(15000),
      });
      if (response.status !== 204) throw new Error("Backup unavailable");
      last = body;
      if (username === input.value) status.value = "Saved at " + new Date().toLocaleTimeString();
    } catch {
      if (username === input.value) status.value = "Backup failed. Retrying in a minute.";
    } finally {
      setBusy(false);
    }
  }

  restore.onclick = async () => {
    const username = input.value;
    if (!username || !input.reportValidity()) {
      status.value = "Enter a backup username.";
      return;
    }
    setBusy(true);
    status.value = "Finding latest backup…";
    try {
      const response = await fetch("/api/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username }),
        signal: AbortSignal.timeout(15000),
      });
      if (response.status === 404) {
        status.value = "No backup found for this name.";
        return;
      }
      if (!response.ok) throw new Error("Restore unavailable");
      const { savedAt, config, patterns } = await response.json();
      if (
        !confirm(
          `Replace local settings and all pattern statistics with the backup for ${username} ` +
            `from ${savedAt} UTC (${patterns.length} patterns)? This cannot be undone.`
        )
      ) {
        status.value = "Restore cancelled.";
        return;
      }
      await storage.restoreSnapshot(config, patterns);
      location.reload();
    } catch {
      status.value = "Restore failed. Local data unchanged.";
    } finally {
      setBusy(false);
    }
  };

  input.oninput = () => {
    localStorage.removeItem(key);
    last = "";
    status.value = "Paused. Save to enable. Clear to disable.";
  };
  form.onsubmit = (event) => {
    event.preventDefault();
    if (!input.value) {
      localStorage.removeItem(key);
      status.value = "Off";
      return;
    }
    localStorage.setItem(key, input.value);
    void sync(true);
  };
  if (input.value && !hasConfig) {
    localStorage.removeItem(key);
    status.value = "Local settings missing. Backups paused. Restore before saving.";
  } else if (input.value) status.value = "Enabled. Checking every minute.";
  setInterval(() => void sync(), 60000);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) void sync();
  });
}
