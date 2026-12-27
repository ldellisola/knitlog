# Pattern format, version 0.1

A draft: until 1.0, any version may change the format. Every file states its `schemaVersion`, and each version has its own folder under `schema/`.

| File | What it is |
| --- | --- |
| [`pattern.schema.json`](../schema/v0.1/pattern.schema.json) | A pattern. Never changes while you knit. |
| [`project.schema.json`](../schema/v0.1/project.schema.json) | One knitting of a pattern: size, real yarn, personal changes, progress. |
| [`stitches.json`](../schema/v0.1/stitches.json) | Shared stitch library. |
| [Example pattern](../examples/fjord-scarf.pattern.json) and [project](../examples/fjord-scarf.project.json) | Lace and a cable, knitted flat. |

`schemaVersion` is the version of the format. A pattern's own `version` is a whole number raised when its content changes.

## Rules

- **English and metric.** Translate other languages, and record the original in `source.originalLanguage`.
- **Sizes.** A number is one value for every size, or an array with one value per size in `sizes` order. `null` means it does not apply. Use `sizes` on a step or work item that only some sizes need.
- **Text.** `{name}` in the text of a step, a shaping or a stitch pattern is filled from its `values`. Notes cannot be filled in. Never write a size-dependent number directly in the text.
- **Yarn.** A pattern gives only weight, colour and, if known, metres. Brand, shade and dye lot belong to the project.

## Parts and steps

`make: 2` knits a part twice, and `startsFrom` joins the live stitches of earlier parts.

| Field | Use |
| --- | --- |
| `work` | Charts or stitch patterns, one after the other. `loop` repeats until the step ends. `panels` puts them side by side, also until the step ends, so it comes last. |
| `continues` | On a work item with `loop` or `panels`: start after the row where the same chart or stitch pattern stopped earlier in this part, instead of at row 1. |
| `rows` | The step has a known number of rows or rounds. |
| `length` | Work until it measures this. |
| `repeat` | Something counted that is not tied to a row, such as "increase every 3 cm". |
| `firstRow` | The side a flat step starts on, if not the right side. |
| `shaping` | Happens on given rows while `work` continues, on the same row counter. |
| `change`, `stitchCount` | One-off stitch change, and the stitches left after the step. |

A step with none of these is simply ticked off.

## Charts and stitches

- `rows` are listed top first, as printed. Row 1 is the last string. Columns count from the left.
- `repeat` is the part of the chart that repeats across; cells outside it are worked once.
- In flat knitting the sides alternate through a step. It starts on the right side, unless the step's `firstRow` says otherwise, a pattern `continues` after a right-side row, or a chart's `firstRow` settles it.
- Charts show the right side of the fabric. The library says how to work a stitch on the wrong side.
- Each `legend` symbol has a `stitch`, a `yarn`, or both. The defaults are knit and the background yarn.
- A stitch wider than one cell repeats its symbol: a 4-stitch cable is `FFFF`.
- Stitches missing from the library go in the pattern's `stitches`.

- A chart may grow, for example in a shawl. Its edges then change and its `repeat` stays the same.

## Checks beyond the schema

A valid pattern must also pass these, for every size. They are implemented in `packages/core`.

1. Per-size arrays are as long as `sizes`.
2. Every `{name}` has a value, and every referenced id exists.
3. The previous count plus all changes equals `stitchCount`.
4. Each chart row uses as many stitches as the row below made, and so does the `repeat` within it. When a chart is worked again, row 1 follows the last row.
5. Stitch counts fit the pattern repeat every time a chart starts, unless it is `anchored`.
6. Panels add up to the stitches on the needle when the step starts, before or after any shaping on its first row.
7. Charts and shaping fit within `rows`.

Counts go up to 10,000 and `make` up to 100, so that a mistyped number cannot exhaust a phone or the server.

## Overrides

A project lists its changes as `part`, `step`, `field` and `value`, for its chosen size. They apply to every copy of the part. Related numbers are not recalculated: the app applies the overrides, runs the checks again and warns about anything that no longer adds up.
