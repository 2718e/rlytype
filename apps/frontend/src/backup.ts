import { storage } from "@rlytype/storage";

export function initBackup() {
  const form = document.querySelector<HTMLFormElement>("#backup")!;
  const input = form.querySelector("input")!;
  const status = form.querySelector("output")!;
  const button = form.querySelector("button")!;
  const key = "rlytype.backupName";
  input.value = localStorage.getItem(key) || "";
  let last = "";
  let busy = false;

  async function sync(force = false) {
    const username = input.value;
    if (busy || !username || !input.validity.valid || username !== localStorage.getItem(key))
      return;
    busy = true;
    button.disabled = true;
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
      busy = false;
      button.disabled = false;
    }
  }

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
  if (input.value) status.value = "Enabled. Checking every minute.";
  setInterval(() => void sync(), 60000);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) void sync();
  });
}
