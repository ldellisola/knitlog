# knitlog

Keep knitting patterns and follow them row by row, on your phone, also without a connection. A personal, self-hosted app: one person, one container, no accounts.

- Patterns are JSON files in [an open format](docs/pattern-format.md), checked when you import them.
- Pick a size, record your real yarn and change numbers to fit you. The pattern itself never changes.
- An agent skill turns a PDF, photos or an idea into a pattern file.

knitlog has no login of its own. Read [how to deploy it](docs/deploy.md) before you put it online.

## Develop

Needs Node 22.18 or newer.

```sh
npm install
npm run dev -w @knitlog/api   # http://localhost:3000, data in apps/api/data
npm run dev -w @knitlog/web   # in a second terminal: open the address it prints
```

There is an [example pattern](examples/fjord-scarf.pattern.json) to import.

```sh
npm run typecheck
npm test
npm run build -w @knitlog/web
npm run e2e -w @knitlog/web   # once before: npx playwright install chromium
```

The code is described in [docs/architecture.md](docs/architecture.md). Every push to `main` that passes these checks is published as `ghcr.io/ldellisola/knitlog:latest`.

## The pattern skill

[`skill/knitlog-pattern`](skill/knitlog-pattern/SKILL.md) teaches Claude to write a pattern file and check it before you import it.

- **Claude app:** run `node skill/build.mjs --zip ~/knitlog-pattern.zip` and upload that file as a skill in the settings.
- **Claude Code:** copy the folder `skill/knitlog-pattern` to `~/.claude/skills/`.

Then ask Claude to turn your pattern into a knitlog file, and import the result in the app.

After changing the format or `packages/core`, run `node skill/build.mjs` and commit what it writes.

## License

[MIT](LICENSE)
