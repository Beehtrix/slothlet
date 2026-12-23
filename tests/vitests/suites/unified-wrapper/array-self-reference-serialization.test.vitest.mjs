/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/array-self-reference-serialization.test.vitest.mjs
 *	@Date: 2026-12-22T00:00:00-08:00 (1797926400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T07:44:38-08:00 (1798040678)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A self-referencing array export serializes as the plain array does to `JSON.stringify` and
 * `structuredClone` (#2072), and #1943's exported array throws the converting-circular `TypeError` from
 * `JSON.stringify`, with permissions off and on, alone and beside another export.
 *
 * @description
 * Plain JS throws the converting-circular `TypeError` from `JSON.stringify` straight away, and `structuredClone` copies
 * the cycle. A node of such an array hung both: `JSON.stringify` reached the node's `toJSON`, whose reconstruction of
 * the data walked the element that is the array again as a new node at each level, and the clone walk met a new view of
 * the array at each level too. The element that is the array answers the node (#2072), so the reconstruction hands back
 * the module's own array, whose cycle `JSON.stringify` refuses as it refuses the plain one's, and the clone walk meets
 * the node it is copying and hands the copy its own cycle back.
 *
 * @module tests/vitests/suites/unified-wrapper/array-self-reference-serialization
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolve } from "node:path";

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

let api;

afterEach(async () => {
	if (api?.shutdown) await api.shutdown();
	api = null;
});

describe.each(matrix)("a self-referencing array export serializes as the plain array does — $mode, $runtime", ({ mode, runtime }) => {
	it("JSON.stringify throws the TypeError plain JS throws", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_2072_arr"), mode, runtime, silent: true });
		await api.arr;
		const twin = [1, 2];
		twin.push(twin);
		let twinError = null;
		try {
			JSON.stringify(twin);
		} catch (error) {
			twinError = error;
		}
		expect(twinError).toBeInstanceOf(TypeError);
		let error = null;
		try {
			JSON.stringify(api.arr);
		} catch (caught) {
			error = caught;
		}
		expect(error).toBeInstanceOf(TypeError);
		// The TypeError is the plain one: the same class, and the circle closes at the same index. The
		// constructor line differs by one word, and can not match: the node's print is a Proxy's, and
		// JSON.stringify reads the constructor of the cycle's start behind the Proxy's traps, where the plain
		// array's is its own — so the plain array's line names Array and the node's names Object.
		expect(error?.message.split("\n").at(-1)).toBe(twinError?.message.split("\n").at(-1));
		expect(error?.message.split("\n")[0]).toBe(twinError?.message.split("\n")[0]);
	});

	it("structuredClone copies the cycle, as the plain array clones", async () => {
		api = await slothlet({ base: resolve("api_tests/api_test_2072_arr"), mode, runtime, silent: true });
		await api.arr;
		const twin = [1, 2];
		twin.push(twin);
		const twinCopy = structuredClone(twin);
		expect(twinCopy[2]).toBe(twinCopy);
		const copy = structuredClone(api.arr);
		expect(copy[2]).toBe(copy);
		expect(copy[0]).toBe(1);
	});

	it("#1943: JSON.stringify of the exported array throws the TypeError, with permissions off and on", async () => {
		for (const permissions of [undefined, { mode: "on", policy: "allow" }]) {
			api = await slothlet({ base: resolve("api_tests/api_test_2072_arr"), mode, runtime, silent: true, permissions });
			await api.data;
			const twin = [1, 2];
			twin.push(twin);
			let twinError = null;
			try {
				JSON.stringify(twin);
			} catch (error) {
				twinError = error;
			}
			expect(twinError).toBeInstanceOf(TypeError);
			let error = null;
			try {
				JSON.stringify(api.data.a);
			} catch (caught) {
				error = caught;
			}
			expect(error).toBeInstanceOf(TypeError);
			expect(error?.message.split("\n").at(-1)).toBe(twinError?.message.split("\n").at(-1));
			await api.shutdown();
		}
		api = null;
	});

	it("#1943: JSON.stringify beside another export throws the TypeError too, with permissions off and on", async () => {
		for (const permissions of [undefined, { mode: "on", policy: "allow" }]) {
			api = await slothlet({ base: resolve("api_tests/api_test_2072_arr"), mode, runtime, silent: true, permissions });
			await api.dataMore;
			let error = null;
			try {
				JSON.stringify(api.dataMore.a);
			} catch (caught) {
				error = caught;
			}
			expect(error).toBeInstanceOf(TypeError);
			expect(api.dataMore.other.v).toBe(1);
			await api.shutdown();
		}
		api = null;
	});
});
