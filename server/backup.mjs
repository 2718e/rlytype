import { Buffer } from "node:buffer";
import process from "node:process";
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { mkdirSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";

const dist = fileURLToPath(new URL("../apps/frontend/dist/", import.meta.url));
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

function validName(username) {
  return typeof username === "string" && /^[a-zA-Z0-9_-]{1,40}$/.test(username);
}

function valid(data) {
  const { username, config, patterns } = data ?? {};
  return (
    validName(username) &&
    config &&
    typeof config.language === "string" &&
    Number.isFinite(config.targetWpm) &&
    (config.autoWpm === undefined || typeof config.autoWpm === "boolean") &&
    ["reinforced", "sequential"].includes(config.learningMode) &&
    ["all", "unigram", "bigram", "trigram"].includes(config.currentStage) &&
    Array.isArray(patterns) &&
    patterns.every(
      (p) =>
        typeof p?.id === "string" &&
        p.id.length > 0 &&
        Number.isSafeInteger(p.attempts) &&
        p.attempts >= 0 &&
        Number.isFinite(p.ewmaLatency) &&
        p.ewmaLatency >= 0 &&
        [p.accuracySamples, p.latencySamples, p.lastPracticedAt].every(
          (n) => n === undefined || (Number.isSafeInteger(n) && n >= 0)
        ) &&
        (p.ewmaAccuracy === undefined ||
          (Number.isFinite(p.ewmaAccuracy) && p.ewmaAccuracy >= 0 && p.ewmaAccuracy <= 1))
    )
  );
}

export function backupServer(filename) {
  const db = new DatabaseSync(filename);
  db.exec(`
    CREATE TABLE IF NOT EXISTS snapshots (
      id INTEGER PRIMARY KEY, username TEXT NOT NULL,
      saved_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, payload TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS by_user ON snapshots(username, id);
    CREATE VIEW IF NOT EXISTS pattern_history AS
      SELECT s.id AS snapshot_id, username, saved_at,
        j.value ->> 'id' AS pattern, j.value ->> 'attempts' AS attempts,
        j.value ->> 'ewmaLatency' AS latency_ms
      FROM snapshots s, json_each(s.payload, '$.patterns') j;
  `);
  const save = db.prepare(`INSERT INTO snapshots(username,payload)
    SELECT ?, ? WHERE ? = COALESCE((SELECT MAX(id) FROM snapshots WHERE username=?), 0)
    AND ? IS NOT (SELECT payload FROM snapshots WHERE username=? ORDER BY id DESC LIMIT 1)`);
  const latest = db.prepare(
    "SELECT id, saved_at, payload FROM snapshots WHERE username=? ORDER BY id DESC LIMIT 1"
  );
  const version = db.prepare("SELECT MAX(id) AS id FROM snapshots WHERE username=?");
  const server = createServer(async (req, res) => {
    const end = (code) => res.writeHead(code).end();
    try {
      const path = new URL(req.url, "http://localhost").pathname;
      if (path === "/api/backup" || path === "/api/restore" || path === "/api/version") {
        if (req.method !== "POST") return end(405);
        if (req.headers["content-type"] !== "application/json") return end(415);
        if (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin")
          return end(403);
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 8 * 1024 * 1024) return end(413);
          chunks.push(chunk);
        }
        const data = JSON.parse(Buffer.concat(chunks).toString());
        if (!validName(data?.username)) return end(400);
        if (path === "/api/version") {
          res.setHeader("Cache-Control", "no-store");
          res.setHeader("X-Snapshot-Version", version.get(data.username).id ?? 0);
          return end(204);
        }
        if (path === "/api/restore") {
          const row = latest.get(data.username);
          if (!row) return end(404);
          const snapshot = JSON.parse(row.payload);
          if (!valid({ ...snapshot, username: data.username })) return end(422);
          res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
          return res.end(JSON.stringify({ version: row.id, savedAt: row.saved_at, ...snapshot }));
        }
        if (!valid(data)) return end(400);
        const { username, config, patterns } = data;
        const payload = JSON.stringify({ config, patterns });
        const base = data.version ?? 0;
        if (!Number.isSafeInteger(base) || base < 0) return end(400);
        // Compare and insert in one SQLite statement, even with concurrent writers.
        const result = save.run(username, payload, base, username, payload, username);
        const row = result.changes ? null : latest.get(username);
        // Identical retries are safe even if the previous response was lost.
        if (!result.changes && row?.payload !== payload) return end(409);
        res.setHeader("X-Snapshot-Version", row?.id ?? result.lastInsertRowid);
        return end(204);
      }
      if (req.method !== "GET" && req.method !== "HEAD") return end(405);
      const file = resolve(dist, path === "/" ? "index.html" : decodeURIComponent(path.slice(1)));
      if (!file.startsWith(dist)) return end(404);
      const body = await readFile(file);
      res
        .writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream" })
        .end(body);
    } catch (error) {
      if (error instanceof SyntaxError || error instanceof URIError) return end(400);
      if (["ENOENT", "EISDIR", "ENOTDIR"].includes(error.code)) return end(404);
      console.error(error);
      end(500);
    }
  });
  return server.on("close", () => db.close());
}

if (import.meta.main) {
  const filename = resolve(
    process.env.RLYTYPE_DB || homedir() + "/.local/share/rlytype/backup.sqlite"
  );
  if (filename.startsWith(dist)) throw new Error("Keep the database outside dist");
  mkdirSync(dirname(filename), { recursive: true, mode: 0o700 });
  const port = Number(process.env.PORT || 4173);
  backupServer(filename).listen(port, "127.0.0.1", () =>
    console.log(`http://127.0.0.1:${port} → ${filename}`)
  );
}
