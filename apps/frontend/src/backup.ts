import { storage } from "@rlytype/storage";

export function initBackup(hasConfig: boolean) {
  const form = document.querySelector<HTMLFormElement>("#backup")!;
  const input = form.querySelector("input")!;
  const status = form.querySelector("output")!;
  const button = form.querySelector("button")!;
  const restore = form.querySelector<HTMLButtonElement>("#restore")!;
  const key = "rlytype.backupName";
  input.value = localStorage.getItem(key) || "";
  // Only one local history exists, even when the user changes backup names.
  const versionKey = "rlytype.backupVersion";
  if (!hasConfig) localStorage.removeItem(versionKey);
  let base = localStorage.getItem(versionKey);
  let last = "";
  let conflict = "";

  function remember(username: string, version: number) {
    if (!Number.isSafeInteger(version) || version <= 0) throw new Error("Invalid snapshot version");
    base = username + ":" + version;
    localStorage.setItem(versionKey, base);
  }

  function pause(username: string) {
    conflict = username;
    status.value =
      "Server backup differs. Uploads paused. Restore latest or save under a new name.";
  }

  function versionFor(username: string) {
    return base?.startsWith(username + ":") ? Number(base.split(":")[1]) : 0;
  }

  function setBusy(value: boolean) {
    button.disabled = restore.disabled = input.disabled = value;
  }

  async function sync(force = false, checkOnly = false) {
    const username = input.value;
    if (
      button.disabled ||
      !username ||
      !input.validity.valid ||
      username !== localStorage.getItem(key)
    )
      return;
    if (conflict === username) return pause(username);
    setBusy(true);
    try {
      const version = versionFor(username);
      const config = checkOnly ? null : await storage.loadConfig();
      const patterns = config ? await storage.loadAllPatternStats() : [];
      const body = JSON.stringify({ username, config, patterns });
      if (checkOnly || !config || (!force && body === last)) {
        const response = await fetch("/api/version", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username }),
          signal: AbortSignal.timeout(15000),
        });
        if (response.status !== 204) throw new Error("Backup unavailable");
        if (response.headers.get("X-Snapshot-Version") !== String(version)) pause(username);
        return;
      }
      status.value = "Saving…";
      const response = await fetch("/api/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, config, patterns, version }),
        signal: AbortSignal.timeout(15000),
      });
      if (response.status === 409) return pause(username);
      if (response.status !== 204) throw new Error("Backup unavailable");
      remember(username, Number(response.headers.get("X-Snapshot-Version")));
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
      const { version, savedAt, config, patterns } = await response.json();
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
      remember(username, version);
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
    conflict = "";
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
  } else if (input.value) {
    status.value = "Enabled. Checking every minute.";
    void sync(false, !!versionFor(input.value));
  }
  setInterval(() => void sync(), 60000);
  document.addEventListener("visibilitychange", () => {
    void sync(false, !document.hidden);
  });
}
