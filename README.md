# knitlog

Keep track of knitting patterns and follow them. A personal, self-hosted app; so far it has the format and the shared logic.

- [Pattern format](docs/pattern-format.md)
- `packages/core`: checks patterns and projects, picks the numbers for a size, applies overrides and says what to do on each row

Needs Node 22 or newer.

```sh
npm install
npm test
npm run typecheck
```
