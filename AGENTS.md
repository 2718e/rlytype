# RlyType

- [Architecture](docs/architecture.md) maps the browser app, workspace packages and optional backup server.
- [Exercise priority](docs/exercise-priority.md) explains scoring, scheduling and automatic WPM.
- [SQLite backup](docs/sqlite-backup.md) covers snapshot storage and recovery.

## Checks

Run from the repository root with workspace dependencies installed.

- `npm run lint` and `npm run build` check the workspaces.
- `npm test --workspace @rlytype/engine` runs the practice tests. The root test script is a placeholder.
- `node --test server/backup.test.mjs` checks backup and restore on Node with SQLite support.
