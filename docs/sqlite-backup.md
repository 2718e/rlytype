# Local SQLite backups

Use Node 24.13 or newer. From the repository root with dependencies installed, run

```sh
(cd apps/frontend && ../../node_modules/.bin/tsc && ../../node_modules/.bin/vite build --mode backup)
RLYTYPE_DB=/new-projects/rlytype-data/backup.sqlite node server/backup.mjs
```

Open http://127.0.0.1:4173 through guest loopback or host port forwarding. Keep the same URL and browser profile. IndexedDB is scoped to the origin, so practice on rlytype.com or another port won't appear here. Set PORT to override 4173. The default database under ~/.local/share/rlytype lives on the guest disk and may disappear on recreation. The command above uses the persistent mount outside the checkout. Keep it private and outside the served dist directory.

Enter a username in the sidebar and press **Save now**. Editing the name pauses automatic saves. Clear it to disable. The name labels this browser's entire history. Changing names does not switch profiles. Anyone with access can read or submit backups under any name. Keep the service private pending the [access plan](single-user-access.md).

The backup build omits Vercel analytics. Ordinary builds keep their existing behaviour. Each minute and when the tab becomes hidden, the browser checks for changes and uploads settings and cumulative pattern statistics. Closing the tab can interrupt a request. Save manually before leaving and check the confirmation. Failed uploads retry while open. The server ignores consecutive identical snapshots per user. Snapshots are retained indefinitely and can grow large. No raw keystrokes, per-error history or cached dictionaries are included.

## Switching browsers

Press **Save now** before leaving the first browser. In the next browser, use the same server and username and choose **Restore latest**. If the name field is blank after reload, re-enter the same name and press **Save now** to enable automatic uploads.

With backups enabled, the browser checks the snapshot version at startup, when the tab becomes visible and during periodic saves. SQLite also checks the version on each write. If another browser saved different progress, uploads pause and the sidebar offers **Restore latest**. Local practice can continue. To keep unsaved local progress, save it under a new, unused name before restoring. There is no automatic merge.

After upgrading, a browser without a recorded version can reconnect if its data matches the latest snapshot. Different data triggers the same warning. Rebuild the frontend and restart the server together.

## Restore from SQLite

Close other tabs running the app. Enter the original username and choose **Restore latest** before pressing **Save now**. Check the UTC timestamp and pattern count, then confirm. The app replaces local settings and all pattern statistics in one IndexedDB transaction and reloads. Cached dictionaries are left alone.

If IndexedDB was lost but the browser remembers the username, automatic uploads pause on startup. After restoring, check your progress and press **Save now** to resume paused backups. If the latest snapshot is wrong, cancel and use the manual procedure below.

## Analysis and older snapshots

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

To recover an older snapshot manually, open the same app in a fresh browser profile, leave backup disabled and use the developer console to import your trusted export. This writes to the current origin. Reload after completion and check progress before enabling backup.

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

## Tests

Run `node --test server/backup.test.mjs` to check validation, deduplication and per-user recovery after restart.

With the backup build running against a disposable SQLite file, run the browser test from the repository root. It uses a separate browser context, saves known data, deletes IndexedDB, restores through the sidebar and verifies both stores after reload. The second test uses two isolated browsers to check stale saves, conflict warnings and resuming after restore.

```sh
agent-browser -s=rly-restore open http://127.0.0.1:4173/
agent-browser -s=rly-restore run-code --filename="$PWD/server/restore.browser.js"
agent-browser -s=rly-restore run-code --filename="$PWD/server/switch.browser.js"
agent-browser -s=rly-restore close
```
