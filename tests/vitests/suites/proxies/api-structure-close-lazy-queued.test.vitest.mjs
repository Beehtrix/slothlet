/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-structure-close-lazy-queued.test.vitest.mjs
 *	@Date: 2026-12-12T13:55:25-08:00 (1797112525)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T15:09:50-08:00 (1797116990)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A closing made below a lazy folder that has not loaded is queued, because what is below is not known yet to be
 * api structure or data. At the load, data closes as the closing asked; structure is refused: the closing never takes effect and is
 * reported by `WARNING_LAZY_WRITE_REFUSED`, and whoever awaits the node gets `LAZY_WRITE_REFUSED` with `API_STRUCTURE_CLOSE_REFUSED` as
 * its cause. This holds in both runtimes, for the host through the parent or through a reference held from before, and for a module
 * through `self`, and nothing is lost when the module's own call finishes before the folder loads.
 * @module tests/vitests/suites/proxies/api-structure-close-lazy-queued
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_structure_close_fnfolder");
const RUNTIMES = ["async", "live"];
const KINDS = ["freeze", "seal", "preventExtensions"];
const STRUCTURE = ["ns.w", "ns.plug", "ns.wsub"];
const WAYS = [
	// Nothing the closing hands back is awaited: a node that has not loaded is a thenable, and awaiting it would load it.
	[
		"through the parent",
		(api, path, kind) => {
			Object[kind](at(api, path));
		}
	],
	[
		"through a reference held from before",
		(api, path, kind, held) => {
			Object[kind](held);
		}
	],
	// A module closing through `self` reads the folders itself: a host that has read them before may have started their load already,
	// and a folder reached directly after its parent loaded is refused at the call. So no reference is held before this one.
	["through self, by a module", (api, path, kind) => api.leaves.closer.close(path, kind), false]
];

const at = (root, path) => path.split(".").reduce((node, key) => node[key], root);

describe.each(RUNTIMES)("a closing queued below a lazy folder that has not loaded (%s)", (runtime) => {
	let api;
	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});
	const load = async () => (api = await slothlet({ base: FIXTURE, mode: "lazy", runtime, silent: true }));

	describe.each(KINDS)("%s", (kind) => {
		describe.each(WAYS)("%s", (_way, close, holds = true) => {
			it.each(STRUCTURE)("%s is structure: the load refuses it, reports it, and the node stays open", async (path) => {
				await load();
				const held = holds ? at(api, path) : undefined;
				await close(api, path, kind, held);
				await expect(Promise.resolve(held ?? at(api, path))).rejects.toMatchObject({
					code: "LAZY_WRITE_REFUSED",
					cause: expect.objectContaining({ code: "API_STRUCTURE_CLOSE_REFUSED" })
				});
				expect(api.slothlet.warnings.get().some((warning) => warning.code === "WARNING_LAZY_WRITE_REFUSED")).toBe(true);
				const node = at(api, path);
				expect([Object.isExtensible(node), Object.isSealed(node), Object.isFrozen(node)]).toEqual([true, false, false]);
				node.mine = 1;
				expect(delete node.mine).toBe(true);
				expect(await node()).toBe(path.split(".")[1]);
			});

			it("ns.solo is data (one function): the load takes the closing", async () => {
				await load();
				const held = holds ? at(api, "ns.solo") : undefined;
				await close(api, "ns.solo", kind, held);
				await api.ns.solo;
				expect(Object.isExtensible(api.ns.solo)).toBe(false);
				expect(Reflect.set(api.ns.solo, "extra", 1)).toBe(false);
				expect(await api.ns.solo()).toBe("solo");
				expect(api.slothlet.warnings.get().some((warning) => warning.code === "WARNING_LAZY_WRITE_REFUSED")).toBe(false);
			});
		});
	});
});
