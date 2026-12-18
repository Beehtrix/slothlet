/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/callable-node-closed-descriptors.test.vitest.mjs
 *	@Date: 2026-12-18T15:00:00-08:00 (1797634800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T15:00:00-08:00 (1797634800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A callable node closed with seal, freeze or preventExtensions describes its own function keys as a plain function does.
 * @description
 * A folder file with a default-exported function and a named export is a callable node. After `Object.seal`, `Object.freeze`,
 * `Object.preventExtensions` or `Object.preventExtensions` with a member fixed first, each own key's descriptor, `Object.isFrozen`,
 * `Object.isSealed`, `Object.isExtensible` and `Reflect.ownKeys` are compared with a plain function closed the same way, on a callable node
 * at the root and one nested, for a function and an arrow function, in eager and lazy, async and live.
 *
 * Fixture (written at run time): `fnode.mjs` and `arrow.mjs` (default function plus a named export) `ns/fnode.mjs` and `ns/sibling.mjs`.
 *
 * @module tests/vitests/suites/core/callable-node-closed-descriptors
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "callable-node-closed-descriptors");
const BASE = path.join(ROOT, "api");

const FUNCTION_SOURCE = `export default function fnode(a, b) {
	return a + b;
}
export const extra = 1;
`;
const ARROW_SOURCE = `export default (a) => a;
export const extra = 1;
`;

const closers = {
	freeze: (o) => Object.freeze(o),
	seal: (o) => Object.seal(o),
	"preventExtensions": (o) => Object.preventExtensions(o),
	"preventExtensions with a fixed member": (o) => {
		Object.defineProperty(o, "extra", { configurable: false });
		Object.preventExtensions(o);
	}
};

const shape = (o) => ({
	keys: Reflect.ownKeys(o).map(String),
	descriptors: Object.fromEntries(
		Reflect.ownKeys(o).map((key) => {
			const held = Object.getOwnPropertyDescriptor(o, key);
			return [String(key), { writable: held.writable, enumerable: held.enumerable, configurable: held.configurable }];
		})
	),
	frozen: Object.isFrozen(o),
	sealed: Object.isSealed(o),
	extensible: Object.isExtensible(o)
});

const twinOf = (kind) => {
	const twin =
		kind === "arrow"
			? (a) => a
			: function fnode(a, b) {
					return a + b;
				};
	twin.extra = 1;
	return twin;
};

const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const targets = [
	{ label: "a function at the root", kind: "function", pick: (api) => api.fnode },
	{ label: "an arrow function at the root", kind: "arrow", pick: (api) => api.arrow },
	{ label: "a function nested", kind: "function", pick: (api) => api.ns.fnode }
];

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "ns"), { recursive: true });
	writeFileSync(path.join(BASE, "fnode.mjs"), FUNCTION_SOURCE);
	writeFileSync(path.join(BASE, "arrow.mjs"), ARROW_SOURCE);
	writeFileSync(path.join(BASE, "ns", "fnode.mjs"), FUNCTION_SOURCE);
	writeFileSync(path.join(BASE, "ns", "sibling.mjs"), "export const other = 2;\n");
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe.each(configs)("a callable node closed describes its own keys as a plain function does ($mode, $runtime)", ({ mode, runtime }) => {
	describe.each(Object.entries(closers))("%s", (_name, close) => {
		it.each(targets)("$label", async ({ kind, pick }) => {
			const api = await slothlet({ base: BASE, mode, runtime, silent: true });
			try {
				// A lazy folder not loaded yet is closed once loaded (see sealShell), so the member is awaited first.
				await pick(api).extra;
				const node = pick(api);
				const twin = twinOf(kind);
				close(node);
				close(twin);
				expect(shape(node)).toEqual(shape(twin));
			} finally {
				await api.shutdown();
			}
		});
	});
});
