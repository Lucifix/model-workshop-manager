/** Writes docs/openapi.json from the endpoint list in lib/openapi.server.ts.
 * Run with `npm run openapi` after changing an endpoint; a test fails while
 * the committed file is out of date. */
import { mkdirSync, writeFileSync } from "node:fs";
import { renderOpenApiJson } from "../lib/openapi.server";

const target = new URL("../../docs/openapi.json", import.meta.url);
mkdirSync(new URL(".", target), { recursive: true });
writeFileSync(target, renderOpenApiJson());
console.log(`Wrote ${target.pathname}`);
