---
name: knitlog-pattern
description: Turns a knitting pattern (PDF, photos, web page, text) or a garment idea into a checked knitlog JSON file to import. Use to add, convert, design or revise a knitlog pattern.
---

# Knitlog pattern

Knitlog shows a knitting pattern row by row, for one chosen size. You write the pattern as one JSON file, and the owner imports it by hand. Someone will knit from it for weeks and trust every number, so **a doubt you mention is worth far more than a guess they discover at the armhole.**

Read before writing:

- `references/pattern-format.md`: the format and its rules
- `references/fjord-scarf.pattern.json`: a small complete example
- `references/stitches.json`: the stitches you can use by id
- `references/pattern.schema.json`: exact field names and types
- `references/terms.md`: Scandinavian and UK terms. Read it unless the source is in US English

## Workflow

1. Read the whole source, including every chart.
2. Plan sizes, parts, charts and steps.
3. Write `<id>.pattern.json`.
4. Run the checker until it is good or only the source's own mistakes remain.
5. Compare the result with the source.
6. Hand over the file with your doubts.

If something essential is missing (a page, a legend, an unreadable chart), ask for it before you start. For smaller gaps, carry on and list them at the end.

## 1. Read the source

Read all of it before writing anything. Patterns put rules that change earlier steps in later paragraphs: "at the same time", "for size L only", a chart note on the last page.

Render PDF pages as images as well as extracting the text. Extraction loses charts and scrambles size tables.

For each chart:

1. Crop it and enlarge it until single cells are clear. Go row by row, in strips of a few rows; from a full-page view you will miscount.
2. Count the columns and rows, and compare with the numbers printed at the edge. The checker cannot see a missing pair of identical rows.
3. Read the legend first, then transcribe row by row. For a clean digital colour chart, a script that samples the centre of each cell is more reliable than your eyes; look at the result anyway.
4. Note the repeat, the arrows or markers for each size, and which rows are printed. Some charts only show right-side rows: add the rows in between, as the pattern describes them.

## 2. Translate and convert

- English, in standard US terms, in your own short sentences. Set `source.originalLanguage` (such as `no`) if you translated.
- Centimetres, millimetres and metres: inches x 2.54, yards x 0.914. Needle sizes are always mm.
- Decide whether an English source is UK or US before translating anything. The same words mean different things.

The traps that cost the most:

| Source | Means | Not |
| --- | --- | --- |
| Norwegian `r`, `vr` | knit, purl | row |
| Norwegian `p`, `omg` | row, round | purl |
| `2 r sm` | k2tog | 2 rows |
| `kast` | yo | cast on |
| `fell av` / "fell 3 m i beg av p" | bind off | decrease |
| `felle`, `fell 1 m` | decrease | bind off |
| UK "cast off", "tension", "moss stitch" | bind off, gauge, seed stitch | US moss stitch |

## 3. Sizes and numbers

`sizes` keeps the source's order, and every per-size array follows it. "82 (88) 94 (100)" becomes `[82, 88, 94, 100]`. A dash or 0 for one size is `null` (does not apply).

- Put every size-dependent number in the text through `values`: `"Cast on {sts} sts."`. A number typed into the text would be wrong for the other sizes. This works in steps, shaping and stitch patterns ("K{n}, ssk, turn"), not in notes.
- Give `stitchCount` wherever the source states a count, after each cast-on and after each change. It is what the checker checks against. If you calculated it yourself, that is fine too, as long as the calculation starts from the source.
- The checker does not compare `values` with `stitchCount` or `change`. Fill them from the same source number, and compare them yourself.

## 4. Parts and steps

A **part** is a piece worked in one go. Split where the knitter would put the work down: body, sleeve, yoke, neckband.

- Two sleeves are one part with `make: 2`, so each is tracked separately. If the second differs (a mirrored front, a thumb on the other side), make two parts.
- `startsFrom: ["body", "sleeve"]` joins **all** live stitches of those parts, with `make` counted, in the first step. Underarm stitches put on hold or bound off must be taken away with `change` before that.
- A part that uses only some live stitches, or picks up new ones (thumb, neckband, one front), has no `startsFrom`. Its first step says where the stitches come from and gives `stitchCount`. In the middle of a part, do the same with `resetsCount: true`.

One **step** is one thing to tick off. Choose by how the knitter knows it is finished:

| The source says | Use |
| --- | --- |
| "work 6 rounds", "work chart A once" | `rows`, or just `work`: chart rows are added up |
| "until it measures 34 cm" | `length`, from the start of the `step` or the `part` |
| "increase every 3 cm, 12 times" | `repeat` with `times` and `change`; no row is known |
| "decrease every 2nd round, 20 times" | `shaping` |
| "increase 12 sts evenly" | `change` |
| "cut the yarn", "place a marker" | text only |

**"At the same time" is one step.** The app shows the pattern row and the shaping for the row the knitter is on, which only works if they share a row counter. So put the charts in `work` and every simultaneous decrease in `shaping` of the same step, with the total `rows`. `start` is the first row of the step where it happens, counted from 1.

- `start` and `every` are the same for all sizes. If the interval differs, add one shaping entry per interval and set `times` to `null` for the sizes it does not concern: every 8th round `[10, null]`, every 7th `[null, 11]`.
- `change` counts all stitches in the row: a raglan round with 8 decreases is `-8`.
- `changes: [-3, -2, -1]` is for steps such as an armhole bind-off with a different number each time, equal for all sizes.
- **Carrying on in pattern.** Every work item starts at its first row. When a step goes on with a chart or stitch pattern from an earlier step ("continue in pattern and shape the armholes"), set `continues: true` with `loop: true` or `panels`. The app then starts after the last row that was knitted. It only looks back within the same part. If the pattern comes from another part, or the source starts it again at row 1, leave `continues` out; in the first case tell the knitter in the text to carry on from their last pattern row.
- `panels` are as wide as they are when the step starts, before any shaping. The app stops showing the widths once shaping changes them. Panels go on until the step ends, so give the step `rows` or a `length`.
- If the shaping goes on past the end of a chart, end `work` with a plain stitch pattern and `loop: true`.
- If the size decides how many plain rounds come before a chart, use `times: [4, 6, 8]` on the plain pattern. `null` or `0` skips it for that size.

Seaming, weaving in and blocking are text-only steps at the end of the last part, or a `finishing` part of their own.

Ids are lowercase English words such as `body` and `raglan`, not numbers, because the owner's progress refers to them.

## 5. Charts and stitch patterns

Use a **chart** when the source has one. Use a **stitch pattern** for written rows ("Row 1: *k2, p2*") and for plain fabric such as ribbing or stockinette. Do not draw charts from written lace unless asked: that adds a chance to get it wrong.

Charts:

- `rows` has the **top row first**, as printed; row 1 is the last string. Each character is one cell. All rows are equally wide.
- Draw what is seen from the **right side**. A cell that shows a purl bump is `p` even in a wrong-side row; the app tells the knitter to knit it there. If row 1 is a wrong-side row, set `firstRow`.
- A `legend` entry has a `stitch`, a `yarn` or both. In a colour chart, cells only have a yarn, and an empty entry `{}` is a knit in the `background` yarn.
- A cable fills as many cells as it is wide: `FFFF` for `c4f`. Look at which strand lies in front to choose front or back.
- Decreases use 2 stitches but fill 1 cell. Where the row gets narrower, fill the gap with `none`, so the grid stays rectangular. Write down the stitch count of every row before you draw such a chart.
- `repeat` is the part that repeats across, `[first, last]` column from the left. Edge stitches lie outside it. Without it, the whole chart repeats.
- A chart may grow, as in a shawl or a thumb gusset. Put the new stitches outside `repeat`, so that the repeat itself stays equally wide. If it grows by whole repeats, `times` or `loop` works it again with more of them. For the same chart on both sides of a centre stitch, use `panels`.
- Use `fit: "anchored"` when the pattern is centred or starts mid-repeat, so the stitch count need not divide by the repeat. Name the column in `anchors`. If each size starts somewhere else, give each its own anchor and its own `work` item with `sizes`. State in the text where to start, because the checker cannot check it.

Stitch patterns:

- `rows` are in **knitting order**, first row first, the opposite of charts. Write what the hands do on that row, so flat and round versions differ: garter is `["Knit"]` flat and `["Knit", "Purl"]` in the round.
- Knitting flat, every step starts on the right side unless its first chart says otherwise with `firstRow`. If a step begins on the wrong side, set `firstRow: "wrong-side"` on the step, and say so in its text.
- Set `multiple` and `plus`, so the checker can test the count.

Stitches not in the library go in the pattern's `stitches`. Count `uses` (from the left needle) and `makes` (left on the right needle), give `width` if it fills more than one cell, and `wrongSide` if it is worked there. Keep the source's own technique: "slip 1, k1, pass over" is a stitch of its own, not `ssk`.

## 6. Yarn, needles, gauge

A yarn has only weight, colour and metres. The knitter chooses the real yarn in their project, so the brand in the source would be noise there. You may mention it in `source.notes`, since it helps when choosing a substitute.

- `metres` = grams needed x metres per ball / grams per ball. 300 g at 105 m per 50 g is 630. If the metres per ball are not in the source, leave `metres` out.
- `weight` is the one the source names (see `references/terms.md`), or else follows from the metres per 100 g. Use the gauge only if the source gives neither, and not for lace, shawls or socks, which are knitted looser or tighter on purpose. In stockinette, stitches per 10 cm: 33+ lace, 29-32 light-fingering, 26-28 fingering, 23-25 sport, 21-22 dk, 18-20 worsted, 16-17 aran, 12-15 bulky, under 12 super-bulky.
- `hex` is your estimate from the picture or the colour name. Make sure the colours in one chart are easy to tell apart.

## 7. Run the checker

This is a required step. Reading JSON does not reveal that a count is off by 4 in size L.

```
node scripts/check.mjs <file> --show --svg <folder>
```

(The path is relative to this skill's folder.) Fix what it reports and run it again. It only counts stitches once references, sizes and charts are right, so new problems can appear after the first are gone. For each problem, **go back to the source first**: nearly always you misread something.

**Never change a number just to satisfy the checker.** If you have looked again and the source itself does not add up, or a cell cannot be read:

- Keep the instruction as the source gives it.
- Leave out the `stitchCount` that does not add up, with `null` for that size only: `[144, null, 184]`. The checker then carries on from its own calculated count. If the source carries on from its stated number instead, set `resetsCount` on the next step, and as its `stitchCount` the count that the source has after that step. This turns off the check of that step for all sizes, so compare the others yourself.
- For an unreadable cell, use what symmetry or the neighbouring repeats suggest, and say so. If nothing suggests it, ask.
- Put a `tip` on the step, so the knitter meets the warning at the right moment. All sizes see it, so name the size it concerns.
- List it for the user.

If a problem still remains, deliver the file anyway and say that the app will refuse it until this is settled.

## 8. Compare with the source

"Good" means that the numbers agree with each other, not with the source. Go through the `--show` output with the source next to it:

- Every size, every number. Read one size from start to end as if you were knitting it.
- "as stated, cannot be checked" and "sts unknown": the checker had nothing to compare with, so be extra careful there. It is normal for a cast-on.
- Shaping fits the length: with 28 rows per 10 cm, an increase on round 59 needs 21 cm. The checker cannot test this in a step worked to a `length`.
- Every paragraph of the source is in a step, a note or a tip. Finishing and making up too.
- Each chart: compare the grid or the SVG with the original, row by row. Motifs that should be symmetric are. To look at the SVG, convert it to PNG with what is available (cairosvg, rsvg-convert, a browser); otherwise the text grid will do.

## Patterns from an idea

Decide the measurements (ask only for what you cannot reasonably assume, such as whom it is for), then calculate from the gauge:

- stitches = finished width x stitches per cm, rounded to fit the pattern repeat. Finished width is the body measurement plus ease: a hat is 5-10 cm smaller than the head, a sweater usually 5-15 cm larger than the chest.
- rows = height x rows per cm. Shaping interval = rows available / number of decreases, rounded down.
- Write crown and yoke decreases as steps ("*K4, k2tog*, repeat to the end") rather than a chart, unless the decreases are part of a cable or lace motif.
- Rounding to a repeat can shift the size by several centimetres. Calculate back, for the height too, and put the real finished size in `measurements`.
- Estimate `metres` only if you can say how, and call it an estimate.

Say in `description` that it is not test-knitted, and say that and the calculation briefly in your message. Do not reproduce an existing designer's pattern from memory: it would be unreliable, and it is theirs.

## New and revised patterns

A new pattern has `version` 1 and an `id` from its name, specific enough not to collide ("nordlys-hat", not "hat").

To revise a pattern that has been imported, start from that JSON file; ask for it if you do not have it. Raise `version` by one, because the app refuses different content under the same version. **Keep all existing part, step, yarn and needle ids, and the order of existing `shaping` entries**: progress and personal changes refer to them. New steps get new ids; never reuse one for something else.

## Final message

Send the file, and always include these four, briefly:

1. **File**: its name, and the sizes it covers.
2. **Assumptions**: what you filled in, such as colours, yarn weight or a calculated count.
3. **Compare with the original**: precise places you are unsure of, such as "chart B, row 14, columns 6-8".
4. **Mistakes in the source**: what does not add up, for which size, and how you handled it.

Write "none" where there is nothing, so the user knows you looked. If it was designed from an idea, add the calculation and that it is not test-knitted.
