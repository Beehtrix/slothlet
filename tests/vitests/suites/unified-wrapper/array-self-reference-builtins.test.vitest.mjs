/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/array-self-reference-builtins.test.vitest.mjs
 *	@Date: 2026-12-22T00:00:00-08:00 (1797926400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T20:38:22-08:00 (1798000702)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An array export that contains itself answers its element as itself, as the plain array does (#2072).
 *
 * @description
 * Plain JS answers a self-referencing array's element as the array itself (`arr[2] === arr`), so a member cycling back
 * to it from inside answers it too, and `util.inspect` prints the cycle once. A node made one child below itself for
 * every read of that element instead — a new node at each level, never finishing — where the function member that is
 * the node's own and the class instance cycling back already answer the node (#913, #1375). An array joins them: the
 * element that is the array is the node, and the array shows its cycle to `util.inspect` the way plain JS prints it.
 *
 * The prints of an ordinary array whose length changed (#1982) don't depend on the cycle; they guard that such an array
 * still prints in full.
 *
 * @module tests/vitests/suites/unified-wrapper/array-self-reference-builtins
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach } from "vitest";
import util from "node:util";
import slothlet from "@cldmv/slothlet";
import { resolve } from "node:path";

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

let api;

afterEach(async () => {
	if (api?.shutdown) await api.shutdown();
	api = null;
	await new Promise((r) => setTimeout(r, 30));
});

describe.each(matrix)("an array export that contains itself answers as the plain array does — $mode, $runtime", ({ mode, runtime }) => {
	it("its element that is itself is the node, as plain JS answers", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_2072_arr"), mode, runtime, silent: true });
		await api.arr;
		const twin = [1, 2];
		twin.push(twin);
		expect(twin[2]).toBe(twin);
		expect(api.arr[2]).toBe(api.arr);
	});

	it("a member that cycles back to it from inside answers the node", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_2072_arr"), mode, runtime, silent: true });
		await api.outer;
		const twinOuter = [1, 2];
		const twinInner = { a: 1 };
		twinInner.up = twinOuter;
		twinOuter.push(twinInner);
		expect(twinOuter[2].up).toBe(twinOuter);
		expect(api.outer[2].up).toBe(api.outer);
	});

	it("an element pushed through the api lands the raw value and reads back as the node", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_2072_arr"), mode, runtime, silent: true });
		await api.pushed;
		api.pushed.list.push(api.pushed.list);
		expect(api.pushed.list[2]).toBe(api.pushed.list);
		expect(await api.pushed.lastIsOwn()).toBe(true);
	});

	it("util.inspect prints the cycle once, as plain JS prints it", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_2072_arr"), mode, runtime, silent: true });
		await api.arr;
		const twin = [1, 2];
		twin.push(twin);
		expect(util.inspect(api.arr, { depth: null })).toBe(util.inspect(twin, { depth: null }));
	});
});
