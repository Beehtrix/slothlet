/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/write-deny-members-1471.test.vitest.mjs
 *	@Date: 2026-12-17T21:44:12-08:00 (1797572652)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-17T22:08:31-08:00 (1797574111)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A deny on an object's `:write` refuses the writes into the object, its members included.
 *
 * @description
 * Fixture `api_test_1471_write_deny_members`: `owner.data.config` is a data object a module owns (`a`, a nested
 * `deep`, an array `list`, a Map `map`), and the writer module `other` owns none of it. A `:write` deny on the
 * object used to refuse only replacing the object itself: an assignment, a `Reflect.set`, a `Object.defineProperty`,
 * a delete, a nested write, an array `push` and a `Map#set` beneath it all went through, where the same deny as
 * `.**:write` refuses every one of them. The rows hold the `:write` deny to that coverage, the replace it already
 * refused, the same refusals under `.**:write`, and the host's own write outside the denied caller. Eager and lazy;
 * async and live (#1471).
 * @module tests/vitests/suites/permissions/write-deny-members-1471
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_1471_write_deny_members");
const DENIED = "PERMISSION_DENIED";

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(matrix)("a :write deny on an object covers its members > $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	/**
	 * Boot the fixture with one deny rule for the writer module, and load the nodes the rows write through.
	 * @param {string} target - The denied target path.
	 * @returns {Promise<object>} The api.
	 */
	const boot = async (target) => {
		api = await slothlet({
			base: FIXTURE,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "other.**", target, effect: "deny" }] }
		});
		await api.owner.data.config;
		await api.other;
		return api;
	};

	/** The object's members, as the api holds them after the writes. */
	const readBack = () => {
		const config = api.owner.data.config;
		return {
			a: config.a,
			deepB: config.deep?.b,
			list: [...(config.list ?? [])],
			map: config.map instanceof Map ? [...config.map.entries()] : null
		};
	};

	it("refuses an assignment to a member", async () => {
		await boot("owner.data.config:write");
		expect(await api.other.assign()).toBe(DENIED);
		expect(readBack()).toEqual({ a: 1, deepB: 1, list: [1], map: [["k", 1]] });
	});

	it("refuses a Reflect.set of a member", async () => {
		await boot("owner.data.config:write");
		expect(await api.other.reflect()).toBe(DENIED);
		expect(readBack()).toEqual({ a: 1, deepB: 1, list: [1], map: [["k", 1]] });
	});

	it("refuses a write to a member of a member", async () => {
		await boot("owner.data.config:write");
		expect(await api.other.nested()).toBe(DENIED);
		expect(readBack()).toEqual({ a: 1, deepB: 1, list: [1], map: [["k", 1]] });
	});

	it("refuses a defineProperty on a member", async () => {
		await boot("owner.data.config:write");
		expect(await api.other.define()).toBe(DENIED);
		expect(readBack()).toEqual({ a: 1, deepB: 1, list: [1], map: [["k", 1]] });
	});

	it("refuses a delete of a member", async () => {
		await boot("owner.data.config:write");
		expect(await api.other.del()).toBe(DENIED);
		expect(readBack()).toEqual({ a: 1, deepB: 1, list: [1], map: [["k", 1]] });
	});

	it("refuses a push onto its array member", async () => {
		await boot("owner.data.config:write");
		expect(await api.other.push()).toBe(DENIED);
		expect(readBack()).toEqual({ a: 1, deepB: 1, list: [1], map: [["k", 1]] });
	});

	it("refuses a Map#set on its map member", async () => {
		await boot("owner.data.config:write");
		expect(await api.other.mapSet()).toBe(DENIED);
		expect(readBack()).toEqual({ a: 1, deepB: 1, list: [1], map: [["k", 1]] });
	});

	it("a control: it still refuses replacing the object", async () => {
		await boot("owner.data.config:write");
		expect(await api.other.replace()).toBe(DENIED);
		expect(readBack()).toEqual({ a: 1, deepB: 1, list: [1], map: [["k", 1]] });
	});

	it("a control: the same deny as .**:write refuses the writes too", async () => {
		await boot("owner.data.config.**:write");
		expect(await api.other.assign()).toBe(DENIED);
		expect(await api.other.push()).toBe(DENIED);
		expect(await api.other.mapSet()).toBe(DENIED);
		expect(readBack()).toEqual({ a: 1, deepB: 1, list: [1], map: [["k", 1]] });
	});

	it("a control: a write outside the denied caller still goes through", async () => {
		await boot("owner.data.config:write");
		api.owner.data.config.a = 2;
		expect(readBack().a).toBe(2);
	});
});
