// eslint-disable-next-line @typescript-eslint/no-unused-expressions -- run-code evaluates this function expression
async (tab) => {
  const browser = tab.context().browser();
  const a = await browser.newPage();
  const b = await browser.newPage();
  const name = "switch-" + Date.now();
  const ready = async (page) => {
    await page.waitForSelector("#language-selector:enabled option:checked", { state: "attached" });
    await page.waitForSelector("#backup-name:enabled");
  };
  const save = async (page, expected) => {
    const response = page.waitForResponse((r) => r.url().endsWith("/api/backup"));
    await page.click("#backup button:first-of-type");
    if ((await response).status() !== expected) throw new Error("Unexpected save result");
    await page.waitForSelector("#backup-name:enabled");
  };
  const restore = async (page) => {
    await page.evaluate(() => {
      window.confirm = () => true;
    });
    await Promise.all([page.waitForEvent("load"), page.click("#restore")]);
    await ready(page);
  };
  const change = (page, value) =>
    page.locator("#target-slider").evaluate((el, value) => {
      el.value = value;
      el.dispatchEvent(new Event("input"));
    }, value);
  try {
    for (const page of [a, b]) {
      page.setDefaultTimeout(5000);
      await page.addInitScript(() => localStorage.setItem("rlytype_tour_seen_v1", "true"));
      await page.goto(tab.url());
      await ready(page);
      await page.fill("#backup-name", name);
    }
    await change(a, "90");
    await save(a, 204);
    await restore(b);
    await b.fill("#backup-name", name);
    await change(b, "100");
    await save(b, 204);
    await change(a, "110");
    await save(a, 409);
    await a.waitForSelector("#backup output:text('Uploads paused')");
    await a.reload();
    await a.waitForSelector("#backup output:text('Uploads paused')");
    await restore(a);
    if ((await a.inputValue("#target-slider")) !== "100")
      throw new Error("Stale save replaced newer progress");
    await change(a, "120");
    await save(a, 204);
    await b.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await b.waitForSelector("#backup output:text('Uploads paused')");
  } finally {
    await a.close();
    await b.close();
  }
}
