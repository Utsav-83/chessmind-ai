import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020";
import type { AnySchema } from "ajv";
import addFormats from "ajv-formats";
import YAML from "yaml";
import { describe, expect, it } from "vitest";
import { games } from "./fixtures";
import { extractMoves } from "./pgn-rules";
import { mockResponses } from "./responses";

const contractPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../docs/openapi.yaml");
const contract = YAML.parse(fs.readFileSync(contractPath, "utf8"));
const ajv = new Ajv2020({ allErrors: true });
addFormats(ajv);
ajv.addSchema(contract, "https://chessmind.local/openapi.yaml");

function dereference(schema: Record<string, unknown>): Record<string, unknown> {
  if (typeof schema.$ref === "string") {
    const target = schema.$ref.replace(/^#\//, "").split("/").map((part) => part.replace(/~1/g, "/").replace(/~0/g, "~")).reduce<unknown>((value, key) => (value as Record<string, unknown>)[key], contract);
    return dereference(target as Record<string, unknown>);
  }
  return Object.fromEntries(Object.entries(schema).map(([key, value]) => [key, Array.isArray(value) ? value.map((item) => item && typeof item === "object" ? dereference(item as Record<string, unknown>) : item) : value && typeof value === "object" ? dereference(value as Record<string, unknown>) : value]));
}

describe("FR-18 mock response contract validity", () => {
  it.each(mockResponses.map((entry) => [entry.schema, entry.value] as const))("validates %s", (name, value) => {
    const response = contract.components.responses[name];
    const rawSchema = response ? response.content["application/json"].schema : { $ref: `#/components/schemas/${name}` };
    const validate = ajv.compile(dereference(rawSchema) as AnySchema);
    expect(validate(value), JSON.stringify(validate.errors)).toBe(true);
  });

  it("includes Scholar's Mate and Fool's Mate demo games with valid PGN moves", () => {
    const mate = games.find((game) => game.event === "Test Mate");
    const fool = games.find((game) => game.event === "Test Fool's Mate");
    expect(mate).toBeDefined();
    expect(fool).toBeDefined();
    expect(mate?.user_color).toBe("white");
    expect(fool?.user_color).toBe("black");
    expect(extractMoves(mate!.pgn_text)).toHaveLength(7);
    expect(extractMoves(fool!.pgn_text)).toHaveLength(4);
  });
});
