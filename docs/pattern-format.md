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
- **Text.** `{name}` in a text is filled from `values`. Never write a size-dependent number directly in the text.
- **Yarn.** A pattern gives only weight, colour and, if known, metres. Brand, shade and dye lot belong to the project.

## Parts and steps

`make: 2` knits a part twice, and `startsFrom` joins the live stitches of earlier parts.

| Field | Use |
| --- | --- |
| `work` | Charts or stitch patterns, one after the other. `panels` puts them side by side. `loop` repeats until the step ends. |
| `rows` | The step has a known number of rows or rounds. |
| `length` | Work until it measures this. |
| `repeat` | Something counted that is not tied to a row, such as "increase every 3 cm". |
| `shaping` | Happens on given rows while `work` continues, on the same row counter. |
| `change`, `stitchCount` | One-off stitch change, and the stitches left after the step. |

A step with none of these is simply ticked off.

## Charts and stitches

- `rows` are listed top first, as printed. Row 1 is the last string. Columns count from the left.
- `repeat` is the part of the chart that repeats across; cells outside it are worked once.
- Charts show the right side of the fabric. The library says how to work a stitch on the wrong side.
- Each `legend` symbol has a `stitch`, a `yarn`, or both. The defaults are knit and the background yarn.
- A stitch wider than one cell repeats its symbol: a 4-stitch cable is `FFFF`.
- Stitches missing from the library go in the pattern's `stitches`.

## Checks beyond the schema

A valid pattern must also pass these, for every size. They are implemented in `packages/core`.

1. Per-size arrays are as long as `sizes`.
2. Every `{name}` has a value, and every referenced id exists.
3. The previous count plus all changes equals `stitchCount`.
4. Each chart row uses as many stitches as the row below made. In a looped chart, row 1 follows the last row.
5. Stitch counts fit the pattern repeat, unless the chart is `anchored`.
6. Panels add up to the stitches on the needle.
7. Charts and shaping fit within `rows`.

## Overrides

A project lists its changes as `part`, `step`, `field` and `value`, for its chosen size. They apply to every copy of the part. Related numbers are not recalculated: the app applies the overrides, runs the checks again and warns about anything that no longer adds up.
