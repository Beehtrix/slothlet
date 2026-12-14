/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/removed-node-stays-dead.test.vitest.mjs
 *	@Date: 2026-12-13T00:00:00-08:00 (1797148800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T00:00:00-08:00 (1797148800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reference to a removed node stays dead (#1452).
 *
 * @description
 * After `api.slothlet.api.remove(path)` a reference kept to the node (or to a node below it) is refused as a removed
 * node is, in eager and lazy mode alike, whether or not a reload came before the remove or after it. Adding something at
 * the same path afterwards makes a new node: the old reference never answers for it.
 *
 * @module tests/vitests/suites/lazy/removed-node-stays-dead
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach, vi } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

vi.setConfig({ hookTimeout: 60000, testTimeout: 60000 });

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime, name: `${mode} ${runtime}` })));
const LEAF = (value) => `export function f() {\n\treturn "${value}";\n}\n`;

/**
 * What a call through a kept reference answers: the value, or the name of what it threw.
 * @param {Function} step - The call.
 * @returns {Promise<string>} The answer.
 */
async function attempt(step) {
	try {
		return await step();
	} catch (error) {
		return error?.code ?? error?.constructor?.name ?? String(error);
	}
}

describe.each(CONFIGS)("a reference to a removed node stays dead (#1452) > $name", ({ mode, runtime }) => {
	let opened = [];
	const roots = [];

	afterEach(async () => {
		for (const instance of opened) await instance.slothlet.shutdown();
		opened = [];
		for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
	});

	/**
	 * Build a tree (base `d1/d2/leaf.mjs` and a sibling folder) and a v2 tree to add after the removal.
	 * @param {string} m - The instance mode.
	 * @returns {Promise<{api: object, v2: string, base: string}>} The instance and the folders.
	 */
	async function open(m) {
		const root = makeTestTmpDirSync("removed-node-stays-dead");
		roots.push(root);
		const base = path.join(root, "base");
		const v2 = path.join(root, "v2");
		mkdirSync(path.join(base, "d1", "d2"), { recursive: true });
		mkdirSync(path.join(base, "keep"), { recursive: true });
		mkdirSync(path.join(v2, "d2"), { recursive: true });
		writeFileSync(path.join(base, "d1", "d2", "leaf.mjs"), LEAF("v1"));
		writeFileSync(path.join(base, "keep", "k.mjs"), LEAF("keep"));
		writeFileSync(path.join(v2, "d2", "leaf.mjs"), LEAF("v2"));
		const api = await slothlet({ base, mode: m, runtime, silent: true, api: { mutations: { add: true, remove: true, reload: true } } });
		opened.push(api);
		return { api, v2, base };
	}

	/**
	 * Keep references to d1, d1.d2 and d1.d2.leaf after loading them.
	 * @param {object} api - The instance.
	 * @returns {Promise<object>} The references.
	 */
	async function keep(api) {
		expect(await api.d1.d2.leaf.f()).toBe("v1");
		return { d1: api.d1, d2: api.d1.d2, leaf: api.d1.d2.leaf };
	}

	const answers = async (refs) => ({
		d1: await attempt(() => refs.d1.d2.leaf.f()),
		d2: await attempt(() => refs.d2.leaf.f()),
		leaf: await attempt(() => refs.leaf.f())
	});

	for (const [title, before, after] of [
		["with no reload", false, false],
		["with a reload before the remove", true, false],
		["with a reload after the remove and re-add", false, true],
		["with a reload before the remove and after the re-add", true, true]
	]) {
		it(`remove then add at the same path, ${title}: the kept references answer as eager's removed nodes do and the new node is another object`, async () => {
			const lazy = await open(mode);
			const twin = await open("eager");
			const kept = await keep(lazy.api);
			const twinKept = await keep(twin.api);
			for (const { api, v2 } of [lazy, twin]) {
				if (before) await api.slothlet.api.reload("d1");
				await api.slothlet.api.remove("d1");
				await api.slothlet.api.add("d1", v2);
				if (after) await api.slothlet.api.reload("d1");
			}
			const got = await answers(kept);
			const want = await answers(twinKept);
			expect(got).toEqual(want);
			// The old references are dead: none of them answers for the new node.
			for (const key of ["d1", "d2", "leaf"]) expect(got[key], `${key} does not answer v2`).not.toBe("v2");
			expect(await lazy.api.d1.d2.leaf.f()).toBe("v2");
			expect(lazy.api.d1).not.toBe(kept.d1);
			expect(lazy.api.d1.d2).not.toBe(kept.d2);
			expect(lazy.api.d1.d2.leaf).not.toBe(kept.leaf);
		});
	}

	it("a nested path: remove d1.d2 after a reload of d1, then add at d1.d2; the kept d2 and leaf stay dead", async () => {
		const lazy = await open(mode);
		const twin = await open("eager");
		const kept = await keep(lazy.api);
		const twinKept = await keep(twin.api);
		for (const { api, v2 } of [lazy, twin]) {
			await api.slothlet.api.reload("d1");
			await api.slothlet.api.remove("d1.d2");
			await api.slothlet.api.add("d1.d2", path.join(v2, "d2"));
		}
		const got = await answers(kept);
		expect(got.d2).toEqual((await answers(twinKept)).d2);
		expect(got.leaf).toEqual((await answers(twinKept)).leaf);
		expect(got.d2).not.toBe("v2");
		expect(got.leaf).not.toBe("v2");
		expect(await lazy.api.d1.d2.leaf.f()).toBe("v2");
		expect(lazy.api.d1.d2).not.toBe(kept.d2);
	});

	it("a kept ref, remove ns.x, then add a different folder at ns.x with no reload: the old refs stay dead", async () => {
		/**
		 * Build one instance with `ns/x/leaf.mjs` and a separate folder `other-x/leaf.mjs` answering "readd".
		 * @param {string} m - Instance mode.
		 * @returns {Promise<{api: object, other: string}>} The instance and the folder to add.
		 */
		async function build(m) {
			const root = makeTestTmpDirSync("removed-node-stays-dead-readd");
			roots.push(root);
			mkdirSync(path.join(root, "base", "ns", "x"), { recursive: true });
			mkdirSync(path.join(root, "other-x"), { recursive: true });
			writeFileSync(path.join(root, "base", "ns", "x", "leaf.mjs"), LEAF("v1"));
			writeFileSync(path.join(root, "base", "ns", "sib.mjs"), LEAF("sib"));
			writeFileSync(path.join(root, "other-x", "leaf.mjs"), LEAF("readd"));
			const api = await slothlet({
				base: path.join(root, "base"),
				mode: m,
				runtime,
				silent: true,
				api: { mutations: { add: true, remove: true, reload: true } }
			});
			opened.push(api);
			return { api, other: path.join(root, "other-x") };
		}
		const refsOf = async (api) => {
			expect(await api.ns.x.leaf.f()).toBe("v1");
			return { ns: api.ns, x: api.ns.x, leaf: api.ns.x.leaf };
		};
		const probe = async (refs) => ({
			x: await attempt(() => refs.x.leaf.f()),
			leaf: await attempt(() => refs.leaf.f())
		});
		const one = await build(mode);
		const twin = await build("eager");
		const kept = await refsOf(one.api);
		const twinKept = await refsOf(twin.api);
		for (const { api, other } of [one, twin]) {
			await api.slothlet.api.remove("ns.x");
			await api.slothlet.api.add("ns.x", other);
		}
		const got = await probe(kept);
		expect(got).toEqual(await probe(twinKept));
		expect(got.x).not.toBe("readd");
		expect(got.leaf).not.toBe("readd");
		expect(await one.api.ns.x.leaf.f()).toBe("readd");
		expect(one.api.ns.x).not.toBe(kept.x);
		expect(one.api.ns.x.leaf).not.toBe(kept.leaf);
	});

	it("a reload after the remove, with nothing re-added, leaves the kept references dead (the removed state wins over a re-point)", async () => {
		const lazy = await open(mode);
		const twin = await open("eager");
		const kept = await keep(lazy.api);
		const twinKept = await keep(twin.api);
		for (const { api } of [lazy, twin]) {
			await api.slothlet.api.remove("d1");
			await api.slothlet.api.reload(".");
		}
		expect(await answers(kept)).toEqual(await answers(twinKept));
	});
});
