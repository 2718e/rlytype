# Local SQLite backups

Use Node 24.13 or newer. From the repository root with dependencies installed, run

```sh
(cd apps/frontend && ../../node_modules/.bin/tsc && ../../node_modules/.bin/vite build --mode backup)
RLYTYPE_DB=/new-projects/rlytype-data/backup.sqlite node server/backup.mjs
```

Open http://127.0.0.1:4173 through guest loopback or host port forwarding. Keep the same URL and browser profile. IndexedDB is scoped to the origin, so practice on rlytype.com or another port won't appear here. Set PORT to override 4173. The default database under ~/.local/share/rlytype lives on the guest disk and may disappear on recreation. The command above uses the persistent mount outside the checkout. Keep it private and outside the served dist directory.

Enter a username in the sidebar and press **Save now**. Editing the name pauses automatic saves. Clear it to disable. The name labels this browser's entire history. Changing names does not switch profiles. Anyone with access can submit data under any name. Keep the service private pending the [access plan](single-user-access.md).

The backup build omits Vercel analytics. Ordinary builds keep their existing behaviour. Each minute and when the tab becomes hidden, the browser checks for changes and uploads settings and cumulative pattern statistics. Closing the tab can interrupt a request. Save manually before leaving and check the confirmation. Failed uploads retry while open. The server ignores consecutive identical snapshots per user. Snapshots are retained indefinitely and can grow large. No raw keystrokes, per-error history or cached dictionaries are included.

## Analysis and recovery

Run SQL against the file locally. Times are UTC. Attempts are cumulative, so don't sum them across snapshots.

```sql
SELECT saved_at, attempts, latency_ms FROM pattern_history
WHERE username='dan' AND pattern='th' ORDER BY snapshot_id;

SELECT id, saved_at, json_array_length(payload, '$.patterns')
FROM snapshots WHERE username='dan' ORDER BY id DESC;
```

Choose a known good snapshot by ID, especially after a browser reset. With the SQLite CLI, export its payload using this example.

```sh
sqlite3 /new-projects/rlytype-data/backup.sqlite 'SELECT payload FROM snapshots WHERE id=42' > recovery.json
```

Recovery is manual. In a fresh browser profile open the same app, leave backup disabled and use the developer console to import your trusted export. This writes to the current origin. Reload after completion and check progress before enabling backup.

```js
const picker = document.createElement("input");
picker.type = "file";
picker.onchange = async () => {
  const {config, patterns} = JSON.parse(await picker.files[0].text());
  const request = indexedDB.open("rlytype_db");
  request.onsuccess = () => {
    const tx = request.result.transaction(["config","patterns"], "readwrite");
    tx.objectStore("config").put(config, "user_config");
    for (const p of patterns) tx.objectStore("patterns").put(p);
    tx.oncomplete = () => location.reload();
    tx.onabort = () => console.error(tx.error);
  };
};
picker.click();
```

Run `node --test server/backup.test.mjs` to check validation, deduplication and persistence.
