/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_reload_kept_collected/collected.mjs
 *	@Date: 2026-12-13T20:03:17+00:00 (1797192197)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T20:04:57+00:00 (1797192297)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A held reference a reload re-pointed releases the old impl's direct export once it is dropped: the
 * lazy api's kept node is re-pointed to its successor, the old plain box object and two of the old impl's plain
 * functions are registered with a FinalizationRegistry, the held reference and the captures are dropped and the
 * garbage collector runs. Prints "released:<which>" for what was collected and "retained:<which>" for what
 * something still holds. Nested members are awaited before use, the way the suite's kept-node rows do. Run with
 * `--expose-gc`; the first argument is the runtime, the second the mode. A post-reload read that answers something
 * else than the fresh value is reported and the collection is measured anyway (the base's kept reference is
 * orphaned, not re-pointed, so its reads answer the dead stand-in there). The plain object members' retention is
 * pre-existing: the re-point and the invalidation keep the old box object and its inner alike, so the rows assert
 * the release the fix's contract covers (the direct export), not the retention.
 * @module api_tests/api_test_reload_kept_collected/collected
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeFileSync } from "node:fs";
import slothlet from "@cldmv/slothlet";

const [runtime = "async", mode = "lazy"] = process.argv.slice(2);
const BASE = path.join(path.dirname(fileURLToPath(import.meta.url)), "api");
// The rewritten file: the same exports, different bytes, so the reload re-imports the module and the old
// namespace object (which pins its exports for the process's whole life) is dropped with the old value.
const REWRITTEN =
	'export const box = {\n\tmark: "old",\n\tinner() {\n\t\treturn "old-inner";\n\t}\n};\nexport function f() {\n\treturn "old-f";\n}\n// rewritten so the reload re-imports\n';
const collected = { box: false, inner: false, f: false };
const registry = new FinalizationRegistry((which) => {
	collected[which] = true;
});
/** The api stays alive across the collection loop: whatever still answers for the old value is its bookkeeping. */
let api;
let kept;
await (async () => {
	api = await slothlet({ base: BASE, runtime, mode, silent: true });
	await api.ns.a;
	kept = api.ns.a;
	const oldBox = await kept.box;
	const oldInner = oldBox.inner;
	const oldF = kept.f;
	if (oldBox.mark !== "old" || oldInner() !== "old-inner" || oldF() !== "old-f") throw new Error("unexpected old value");
	registry.register(oldBox, "box");
	registry.register(oldInner, "inner");
	registry.register(oldF, "f");
	writeFileSync(path.join(BASE, "ns/a.mjs"), REWRITTEN);
	await api.slothlet.api.reload("ns.a");
	try {
		const freshBox = await kept.box;
		const freshMark = freshBox?.mark;
		const freshInner = typeof freshBox?.inner === "function" ? freshBox.inner() : `kind:${typeof freshBox?.inner}`;
		if (freshMark !== "old" || freshInner !== "old-inner") {
			console.error(JSON.stringify({ note: "post-reload read answers something else", freshMark, freshInner }));
		}
	} catch (error) {
		console.error(JSON.stringify({ note: "post-reload read throws", error: `${error?.constructor?.name}:${error?.message}` }));
	}
	// `oldBox`, `oldInner`, `oldF` and the fresh box are dropped with the block's scope; the api stays alive, so
	// whatever still answers for the old value is the api's own bookkeeping.
	kept = null;
})();
for (let round = 0; round < 40 && !(collected.box && collected.inner && collected.f); round++) {
	globalThis.gc();
	await new Promise((resolve) => setTimeout(resolve, 20));
}
const releasedParts = ["box", "inner", "f"].filter((which) => collected[which]);
const retainedParts = ["box", "inner", "f"].filter((which) => !collected[which]);
console.log(`released:${releasedParts.join(",") || "none"} retained:${retainedParts.join(",") || "none"}`);
process.exit(0);
