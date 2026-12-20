// Run with agent-browser run-code against a disposable backup build.
// eslint-disable-next-line @typescript-eslint/no-unused-expressions -- run-code evaluates this function expression
async (tab) => {
  const url = tab.url();
  const page = await tab.context().browser().newPage();
  try {
    await page.goto(url);
    await page.evaluate(() => localStorage.setItem("rlytype_tour_seen_v1", "true"));
    await page.reload();
    const name = "restore-test-" + Date.now();
    const ready = () =>
      page.waitForSelector("#language-selector:enabled option:checked", { state: "attached" });
    await ready();
    const data = await page.evaluate(async () => {
      const db = await new Promise((resolve) => {
        const request = indexedDB.open("rlytype_db");
        request.onsuccess = () => resolve(request.result);
      });
      const tx = db.transaction(["patterns", "config"], "readwrite");
      const config = {
        language: "english_10k.json",
        learningMode: "reinforced",
        currentStage: "unigram",
        targetWpm: 93,
      };
      const pattern = { id: "a", attempts: 42, ewmaLatency: 123 };
      tx.objectStore("config").put(config, "user_config");
      tx.objectStore("patterns").put(pattern);
      await new Promise((resolve) => (tx.oncomplete = resolve));
      db.close();
      return { config, pattern };
    });
    await page.fill("#backup-name", name);
    await page.getByText("Save now", { exact: true }).click();
    await page.waitForSelector("#backup output:text('Saved at')");
    await page.goto(url + "languages.json");
    await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const request = indexedDB.deleteDatabase("rlytype_db");
          request.onsuccess = () => resolve();
          request.onblocked = request.onerror = () => reject(new Error("Delete failed"));
        })
    );
    await page.goto(url);
    await ready();
    await page.waitForSelector("#backup output:text('Backups paused')");
    await page.evaluate(() => {
      window.confirm = () => true;
    });
    await Promise.all([page.waitForEvent("load"), page.click("#restore")]);
    await ready();
    await page.evaluate(async ({ config, pattern }) => {
      const db = await new Promise((resolve) => {
        const request = indexedDB.open("rlytype_db");
        request.onsuccess = () => resolve(request.result);
      });
      const tx = db.transaction(["patterns", "config"]);
      const read = (request) =>
        new Promise((resolve) => (request.onsuccess = () => resolve(request.result)));
      const [settings, stats] = await Promise.all([
        read(tx.objectStore("config").get("user_config")),
        read(tx.objectStore("patterns").getAll()),
      ]);
      db.close();
      if (
        Object.keys(config).some((key) => settings[key] !== config[key]) ||
        JSON.stringify(stats) !== JSON.stringify([pattern])
      )
        throw new Error("Restore mismatch");
    }, data);
  } finally {
    await page.close();
  }
}
