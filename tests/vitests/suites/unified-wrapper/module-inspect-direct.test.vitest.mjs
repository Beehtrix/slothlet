/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/module-inspect-direct.test.vitest.mjs
 *	@Date: 2026-12-18T10:00:00-08:00 (1797616800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T10:00:00-08:00 (1797616800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that calls a value's inspect hook by hand is handed the node, never the value under it, and a
 * value whose hook answers itself prints as plain JS prints it (#1400 #1401).
 * @module tests/vitests/suites/unified-wrapper/module-inspect-direct
 */

import util from "node:util";
import { describe, it, expect, afterEach, beforeAll } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_module_inspect_direct");
const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const OPEN = { mode: "on", policy: "allow" };

const twins = {};
beforeAll(async () => {
	globalThis.__inspectDirect = undefined;
	Object.assign(twins, await import(resolve(FIXTURE, "v", "x.mjs")));
});

let api;
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
});

describe.each(matrix)("a module's own call of a value's inspect hook ($mode, $runtime)", ({ mode, runtime }) => {
	const load = async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: OPEN });
	};

	it.each([
		["guard", 2],
		["subUrl", 2],
		["url", -1],
		["headers", -1],
		["emptyUrl", -1],
		["protoUrl", -1]
	])("%s at depth %i hands back a node, not the raw value", async (name, depth) => {
		await load();
		const result = await api.guest.call.direct(`x.${name}`, depth);
		expect(result.raw).toBe(null);
	});

	it("a class instance whose hook answers itself is shown by its members, not as a Proxy", async () => {
		await load();
		const text = await api.guest.call.shown("x.guard");
		expect(text).not.toMatch(/^Proxy\(/);
		expect(text).toContain("a: 1");
	});

	it.each(["subUrl", "url", "headers", "emptyUrl"])("%s prints what plain JS prints", async (name) => {
		await load();
		expect(await api.guest.call.shown(`x.${name}`)).toBe(util.inspect(twins[name]));
	});

	it("a plain object's hook runs once, on the node, and prints what plain JS prints", async () => {
		await load();
		globalThis.__inspectDirect.runs = 0;
		const text = await api.guest.call.shown("x.plain");
		expect(globalThis.__inspectDirect.runs).toBe(1);
		expect(globalThis.__inspectDirect.thisIsProxy).toBe(true);
		expect(text).toBe(util.inspect(twins.plain));
	});
});
