import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { backupServer } from "./backup.mjs";

test("backups survive restart, deduplicate per user and retain pattern history", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "rlytype-"));
  const file = join(dir, "test.sqlite");
  const server = backupServer(file);
  t.after(() => {
    if (server.listening) server.close();
    rmSync(dir, { recursive: true });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = "http://127.0.0.1:" + server.address().port + "/api/backup";
  const config = {
    language: "english_10k.json",
    targetWpm: 80,
    currentStage: "bigram",
    learningMode: "reinforced",
  };
  const post = async (username, attempts, version) =>
    (
      await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          version,
          config,
          patterns: [{ id: "th", attempts, ewmaLatency: 123 }],
        }),
      })
    ).status;
  assert.equal((await fetch(url)).status, 405);
  assert.equal(await post("", 1), 400);
  assert.equal(await post("a", -1), 400);
  for (const [name, n] of [
    ["a", 1],
    ["b", 1],
    ["a", 1],
  ])
    assert.equal(await post(name, n), 204);
  assert.equal(await post("a", 2), 409);
  assert.equal(await post("a", 2, 2), 409);
  assert.equal(await post("a", 2, 1), 204);
  assert.equal(await post("a", 2, 1), 204);
  assert.equal(await post("a", 3, 1), 409);
  assert.equal(await post("a", 3, -1), 400);
  await new Promise((resolve) => server.close(resolve));
  const restarted = backupServer(file);
  await new Promise((resolve) => restarted.listen(0, "127.0.0.1", resolve));
  t.after(() => restarted.close());
  const restore = (username) =>
    fetch("http://127.0.0.1:" + restarted.address().port + "/api/restore", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username }),
    });
  assert.equal((await restore("")).status, 400);
  assert.equal((await restore("missing")).status, 404);
  for (const [name, attempts] of [
    ["a", 2],
    ["b", 1],
  ]) {
    const response = await restore(name);
    assert.equal(response.status, 200);
    const snapshot = await response.json();
    assert.ok(snapshot.savedAt);
    assert.equal(snapshot.version, name === "a" ? 3 : 2);
    assert.deepEqual(snapshot.config, config);
    assert.deepEqual(snapshot.patterns, [{ id: "th", attempts, ewmaLatency: 123 }]);
  }
  const db = new DatabaseSync(file, { readOnly: true });
  const rows = db
    .prepare(
      "SELECT username,pattern,attempts,latency_ms FROM pattern_history ORDER BY snapshot_id"
    )
    .all();
  db.close();
  assert.deepEqual(
    rows.map((r) => Object.values(r)),
    [
      ["a", "th", 1, 123],
      ["b", "th", 1, 123],
      ["a", "th", 2, 123],
    ]
  );
});
