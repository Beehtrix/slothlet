/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/owner-accessor-writes.test.vitest.mjs
 *	@Date: 2026-12-13T12:52:27-08:00 (1797195147)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T13:04:08-08:00 (1797195848)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The owner grant covers a module's own accessor exactly as it covers its own data member.
 *
 * @description
 * Under `policy: "deny"` with `owner: true`, a module's writes beneath its own subtree are granted by the owner
 * grant — which resolves each path's owner in the ownership registry. The registry records a member the walk reads,
 * and registration never reads a getter (running one would run user code at load), so an accessor's path was
 * registered nowhere and the grant refused the module's own setter while granting the data member beside it. The
 * rows hold the grant to the holding subtree: the owner writes its own accessor (`sx`, own on the shallow object
 * and inherited through a 50-level class chain on `deep`) and its own data member in every flow, another module is
 * still refused both, and the values the writes made hold. Eager and lazy; async and live.
 * @module tests/vitests/suites/permissions/owner-accessor-writes
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_owner_accessor_writes");
const OK = "ok";
const NOT_OWNED = "LOOSE_SET_NOT_OWNED";

/** What each of the module's own writes answers once the grant covers its accessors, and the read back. */
const OWN_OK = { shallowSx: OK, shallowStore: OK, deepSx: OK, deepStore: OK, read: 9 };

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(matrix)("the owner grant covers a module's own accessor > $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	/**
	 * Boot the fixture under `policy: "deny"` with `owner: true`, mount the owner module and the guest, and load
	 * their nodes.
	 * @returns {Promise<object>} The api.
	 */
	const boot = async () => {
		api = await slothlet({
			base: `${FIXTURE}/none`,
			mode,
			runtime,
			silent: true,
			permissions: {
				mode: "on",
				policy: "deny",
				owner: true,
				rules: [
					{ caller: "m.**", target: "slothlet.**", effect: "allow" },
					{ caller: "g.**", target: "slothlet.**", effect: "allow" }
				]
			}
		});
		await api.slothlet.api.add("m", `${FIXTURE}/mod`);
		await api.slothlet.api.add("g", `${FIXTURE}/guest`);
		await api.m.objs;
		await api.m.w;
		await api.g.detail;
		return api;
	};

	/**
	 * Run the writer in one flow: directly, in a full run the host opens, or in a partial run the host opens.
	 * @param {object} who - The module whose writer runs.
	 * @param {string} flow - `none`, `"full"` or `"partial"`.
	 * @returns {Promise<*>} What the writer answered.
	 */
	const flow = (who, flowName) => {
		if (flowName === "none") return who.detail();
		return api.slothlet.context.scope({
			context: {},
			isolation: flowName === "full" ? "full" : "partial",
			fn: () => who.detail()
		});
	};

	it.each(["none", "full", "partial"])("the module's own accessor and data member write in a %s flow", async (flowName) => {
		await boot();
		const { readStore: _readStore, readDeepStore: _readDeepStore, ...answered } = await flow(api.m.w, flowName);
		expect(answered).toEqual(OWN_OK);
		// Under full isolation a module's tree writes land in the run's own copy and never in the instance, so only
		// the none and partial flows leave the values on the instance; the full run held them (the read back above).
		const kept = flowName === "full" ? 1 : 9;
		expect(api.m.objs.shallow.store).toBe(kept);
		expect(api.m.objs.deep.store).toBe(kept);
		expect(api.m.objs.shallow.sx).toBe(kept);
		expect(api.m.objs.deep.sx).toBe(kept);
	});

	// Inside the run the module also reads the data members its setters wrote. Plain JavaScript answers 9 for both. In a full run
	// the read does not show the write of a class instance's inherited setter, which is #1445, so that one row is it.fails
	// until #1445 is fixed; the other flows hold the plain answer.
	for (const flowName of ["none", "full", "partial"]) {
		(flowName === "full" ? it.fails : it)(`the data members the module's setters wrote read back in a ${flowName} flow`, async () => {
			await boot();
			const { readStore, readDeepStore } = await flow(api.m.w, flowName);
			expect({ readStore, readDeepStore }).toEqual({ readStore: 9, readDeepStore: 9 });
		});
	}

	it("a control: the module reads its own accessor and data member", async () => {
		await boot();
		expect(await api.m.w.readOwn()).toEqual({ shallowSx: 1, shallowStore: 1, deepSx: 1, deepStore: 1 });
	});

	it("a control: another module is refused both, and nothing of the owner's changed", async () => {
		await boot();
		// Another module owns none of the holder: the ownership gate refuses it before any rule is asked.
		expect(await api.g.detail()).toEqual({
			shallowSx: NOT_OWNED,
			shallowStore: NOT_OWNED,
			deepSx: NOT_OWNED,
			deepStore: NOT_OWNED
		});
		expect(api.m.objs.shallow.store).toBe(1);
		expect(api.m.objs.deep.store).toBe(1);
	});
});
