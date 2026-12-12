/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-structure-close-lazy-between.test.vitest.mjs
 *	@Date: 2026-12-12T13:12:08-08:00 (1797109928)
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
 * @fileoverview A folder that has not loaded yet is api structure: freezing, sealing or closing it to extension is refused
 * with `API_STRUCTURE_CLOSE_REFUSED` however the host reaches it (through the parent, through a reference held from before,
 * through one held while the folder finishes loading in between, after a leaf deleted a member), in both runtimes, for a folder
 * at the root and one below an `api.add` mount. The folder stays open afterwards and the load reports nothing lost.
 * @module tests/vitests/suites/proxies/api-structure-close-lazy-between
 */

import { describe, it, expect, afterEach } from "vitest";
import { mkdirSync, mkdtempSync, cpSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_structure_close_unloaded");
const RUNTIMES = ["async", "live"];
const KINDS = ["freeze", "seal", "preventExtensions"];
const FOLDERS = [
	// `queued`: nothing above the folder has loaded, so what the folder is (structure or data) is not known yet: a closing is queued, and
	// the load refuses it. Reached directly (its parent has loaded) a folder that has not loaded is refused at the call.
	["a folder below a folder that has not loaded", "ns.inner", null, true],
	["a folder below an api.add mount", "mnt.inner", (base) => ["mnt", resolve(base, "ns")], false]
];
const OPEN = { frozen: false, sealed: false, extensible: true };

const at = (root, path) => path.split(".").reduce((node, key) => node[key], root);
const stateOf = (value) => ({ frozen: Object.isFrozen(value), sealed: Object.isSealed(value), extensible: Object.isExtensible(value) });

/**
 * The code a closing throws, or "closed".
 * @param {string} kind - The closing.
 * @param {object} node - The node.
 * @returns {string} The code.
 */
const closeCode = (kind, node) => {
	try {
		Object[kind](node);
		return "closed";
	} catch (error) {
		return error.code ?? error.message;
	}
};

describe.each(RUNTIMES)("closing a lazy folder that has not loaded (%s)", (runtime) => {
	let api;
	const copies = [];
	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
		while (copies.length) rmSync(copies.pop(), { recursive: true, force: true });
	});

	const load = async (mount) => {
		mkdirSync("tmp", { recursive: true });
		const base = mkdtempSync(resolve("tmp", "structure-close-between-"));
		copies.push(base);
		cpSync(FIXTURE, base, { recursive: true });
		api = await slothlet({ base, mode: "lazy", runtime, silent: true });
		if (mount) await api.slothlet.api.add(...mount(base));
	};

	describe.each(FOLDERS)("%s", (_name, path, mount, queued) => {
		describe.each(KINDS)("%s", (kind) => {
			/**
			 * What a closing below a folder that has not loaded does: accepted at the call, never taking effect, refused by the load and
			 * reported by the warning and by the error the first await of the node gets.
			 * @param {object} node - The node that was closed.
			 * @returns {Promise<void>}
			 */
			const expectQueuedThenRefused = async (node) => {
				await expect(Promise.resolve(node)).rejects.toMatchObject({
					code: "LAZY_WRITE_REFUSED",
					cause: expect.objectContaining({ code: "API_STRUCTURE_CLOSE_REFUSED" })
				});
				expect(api.slothlet.warnings.get().some((warning) => warning.code === "WARNING_LAZY_WRITE_REFUSED")).toBe(true);
				expect(stateOf(at(api, path))).toEqual(OPEN);
				const loaded = at(api, path);
				loaded.mine = 1;
				expect(delete loaded.mine).toBe(true);
			};

			it("through the parent", async () => {
				await load(mount);
				if (queued) {
					expect(closeCode(kind, at(api, path))).toBe("closed");
					await expectQueuedThenRefused(at(api, path));
					return;
				}
				expect(closeCode(kind, at(api, path))).toBe("API_STRUCTURE_CLOSE_REFUSED");
				expect(stateOf(at(api, path))).toEqual(OPEN);
			});

			it("through a reference held from before", async () => {
				await load(mount);
				const held = at(api, path);
				if (queued) {
					expect(closeCode(kind, held)).toBe("closed");
					await expectQueuedThenRefused(held);
					return;
				}
				expect(closeCode(kind, held)).toBe("API_STRUCTURE_CLOSE_REFUSED");
				await held;
				expect(stateOf(held)).toEqual(OPEN);
				expect(stateOf(at(api, path))).toEqual(OPEN);
			});

			it("through a reference held while the folder finishes loading in between", async () => {
				await load(mount);
				const held = at(api, path);
				await at(api, path);
				expect(closeCode(kind, held)).toBe("API_STRUCTURE_CLOSE_REFUSED");
				expect(closeCode(kind, at(api, path))).toBe("API_STRUCTURE_CLOSE_REFUSED");
				expect(stateOf(held)).toEqual(OPEN);
				expect(stateOf(at(api, path))).toEqual(OPEN);
			});

			it.each(["name", "length"])("after a leaf deleted `%s`, with the folder loaded in between", async (key) => {
				await load(mount);
				const held = at(api, path);
				expect(await api.leaves.closer.remove(path, key)).toBe(true);
				expect(closeCode(kind, held)).toBe("API_STRUCTURE_CLOSE_REFUSED");
				expect(closeCode(kind, at(api, path))).toBe("API_STRUCTURE_CLOSE_REFUSED");
				expect(stateOf(held)).toEqual(OPEN);
				expect(stateOf(at(api, path))).toEqual(OPEN);
				held.mine = 1;
				expect(delete held.mine).toBe(true);
			});

			it("after the host deleted `name`, with the folder loaded in between", async () => {
				await load(mount);
				const held = at(api, path);
				expect(delete held.name).toBe(true);
				await at(api, path);
				expect(closeCode(kind, held)).toBe("API_STRUCTURE_CLOSE_REFUSED");
				expect(stateOf(at(api, path))).toEqual(OPEN);
			});
		});
	});
});
