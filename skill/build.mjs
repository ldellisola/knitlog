// Builds the generated files of the skill from the repo.
//   node skill/build.mjs               write them
//   node skill/build.mjs --check       fail if the committed ones are out of date
//   node skill/build.mjs --zip <file>  write them, then zip the skill for upload
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { build } from "esbuild";

const root = fileURLToPath(new URL("..", import.meta.url));
const skill = join(root, "skill/knitlog-pattern");
const { values } = parseArgs({ options: { check: { type: "boolean" }, zip: { type: "string" } } });

const copies = ["schema/v0.1/pattern.schema.json", "schema/v0.1/stitches.json", "examples/fjord-scarf.pattern.json"];
const files = {
  "scripts/check.mjs": await bundleChecker(),
  "references/pattern-format.md": relink(read("docs/pattern-format.md")),
  ...Object.fromEntries(copies.map((path) => [`references/${basename(path)}`, read(path)])),
};

if (values.check) {
  const stale = Object.keys(files).filter((name) => !existsSync(join(skill, name)) || readFileSync(join(skill, name), "utf8") !== files[name]);
  if (stale.length) {
    console.error(`Out of date: ${stale.join(", ")}\nRun "node skill/build.mjs" and commit the result.`);
    process.exit(1);
  }
  console.log("The skill is up to date.");
} else {
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(skill, name)), { recursive: true });
    writeFileSync(join(skill, name), content);
  }
  if (values.zip) {
    const zip = resolve(values.zip);
    rmSync(zip, { force: true }); // zip would add to an existing file
    execFileSync("zip", ["-qrX", zip, basename(skill)], { cwd: dirname(skill), stdio: "inherit" });
    console.log(`Wrote ${zip}`);
  }
}

function read(path) {
  return readFileSync(join(root, path), "utf8");
}

/** Points links at the copies in the skill, and drops links to files it does not have. */
function relink(markdown) {
  return markdown.replace(/\[([^\]]+)\]\((\.\.\/[^)]+)\)/g, (_, text, path) => (copies.includes(path.slice(3)) ? `[${text}](${basename(path)})` : text));
}

async function bundleChecker() {
  const result = await build({
    entryPoints: [join(root, "skill/check-cli.ts")],
    absWorkingDir: root,
    bundle: true,
    write: false,
    minify: true,
    metafile: true,
    charset: "utf8",
    platform: "node",
    format: "esm",
    target: "node18",
    banner: { js: "// Generated from skill/check-cli.ts in the knitlog repo. Do not edit." },
    logLevel: "error",
  });
  return result.outputFiles[0].text + licences(Object.keys(result.metafile.inputs));
}

/** The licences of the bundled packages require their text to come along. */
function licences(inputs) {
  const packages = [...new Set(inputs.flatMap((path) => /^node_modules\/(?:@[^/]+\/)?[^/]+/.exec(path) ?? []))].sort();
  return packages
    .map((path) => {
      const file = readdirSync(join(root, path)).find((name) => /^licen[cs]e/i.test(name));
      return `\n/*\n${basename(path)}\n\n${read(join(path, file)).trim()}\n*/\n`;
    })
    .join("");
}
