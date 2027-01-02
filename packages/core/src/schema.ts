import { Ajv2020, type ErrorObject, type ValidateFunction } from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import patternSchema from "../../../schema/v0.1/pattern.schema.json" with { type: "json" };
import projectSchema from "../../../schema/v0.1/project.schema.json" with { type: "json" };
import library from "../../../schema/v0.1/stitches.json" with { type: "json" };
import type { Stitch } from "./types.ts";

export const stitchLibrary: Record<string, Stitch> = library;

/** Compiles on first use: it takes long enough to notice when the app opens on a phone, and opening does not need it. */
function lazy(schema: object): (input: unknown) => ErrorObject[] {
  let validate: ValidateFunction | undefined;
  return (input) => {
    if (!validate) {
      const ajv = new Ajv2020({ allErrors: true, strict: false });
      addFormats.default(ajv);
      validate = ajv.compile(schema);
    }
    return validate(input) ? [] : (validate.errors ?? []);
  };
}

export const patternSchemaErrors = lazy(patternSchema);
export const projectSchemaErrors = lazy(projectSchema);

export function describeSchemaError(e: ErrorObject): { where: string; message: string } {
  const p = e.params as Record<string, unknown>;
  let message = e.message ?? "is not valid";
  if (e.keyword === "additionalProperties") message = `unknown field "${p.additionalProperty}"`;
  if (e.keyword === "enum") message = `must be one of: ${(p.allowedValues as unknown[]).join(", ")}`;
  if (e.keyword === "const") message = `must be ${JSON.stringify(p.allowedValue)}`;
  return { where: e.instancePath || "/", message };
}
