/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/fixed-readonly-descriptor.test.vitest.mjs
 *	@Date: 2026-12-22T13:42:16-08:00 (1797975736)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T14:03:53-08:00 (1797977033)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A read-only member of a node stays read-only in its description, however it was fixed.
 * @description
 * A member fixed read-only on a node is described `writable: false`, as the same member of a plain object is — when
 * the definition that fixes it is completed by a partial one (`{ configurable: false }`) and when the node is sealed
 * after it — and a write through the node stays refused either way. Each row runs the same steps on a plain twin and
 * on the node and holds their descriptions and their answers equal, outside a run, inside a host run under full
 * isolation and inside one under partial isolation, in eager and lazy, async and live.
 *
 * Fixture (written at run time): `data/obj.mjs` exporting `{ plain: 1 }`.
 *
 * @module tests/vitests/suites/core/fixed-readonly-descriptor
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "fixed-readonly-descriptor");
const BASE = path.join(ROOT, "api");

/**
 * The descriptor a member answers with, reduced to the attributes a description names.
 * @param {object} target - The object to describe.
 * @param {string} key - The member's key.
 * @returns {object|null} The descriptor, or null when the member is absent.
 */
function describeMember(target, key) {
	const held = Object.getOwnPropertyDescriptor(target, key);
	if (held === undefined) return null;
	return "value" in held
		? { value: held.value, writable: held.writable, enumerable: held.enumerable, configurable: held.configurable }
		: { get: typeof held.get, set: typeof held.set, enumerable: held.enumerable, configurable: held.configurable };
}

const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"])
		for (const shape of [
			{ label: "outside a run", run: false, isolation: null },
			{ label: "in a host run, full isolation", run: true, isolation: "full" },
			{ label: "in a host run, partial isolation", run: true, isolation: "partial" }
		])
			CONFIGS.push({ mode, runtime, shape });

for (const { mode, runtime, shape } of CONFIGS) {
	describe(`a read-only member of a node is described read-only (${mode}/${runtime}/${shape.label})`, () => {
		let api;

		beforeAll(async () => {
			rmSync(ROOT, { recursive: true, force: true });
			mkdirSync(path.join(BASE, "data"), { recursive: true });
			writeFileSync(path.join(BASE, "data", "obj.mjs"), "export default { plain: 1 };\n");
		});

		afterAll(async () => {
			rmSync(ROOT, { recursive: true, force: true });
		});

		afterEach(async () => {
			if (api?.shutdown) await api.shutdown();
			api = null;
		});

		/**
		 * Create an instance with this suite's matrix config.
		 * @returns {Promise<object>} Slothlet API proxy.
		 */
		function createInstance() {
			return slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(shape.isolation === null ? {} : { scope: { isolation: shape.isolation } })
			});
		}

		/**
		 * Run the steps through `api` inside a host run when the shape asks for one, or directly.
		 * @param {() => Promise<void>} steps - The steps to run.
		 * @returns {Promise<void>}
		 */
		async function withinShape(steps) {
			api = await createInstance();
			if (!shape.run) return steps();
			return api.slothlet.context.run({}, steps);
		}

		it("a partial definition of a read-only member keeps it read-only", async () => {
			await withinShape(async () => {
				await api.data.obj;
				const node = api.data.obj;
				const twin = { plain: 1 };
				Object.defineProperty(node, "k", { value: 1, writable: false, configurable: true });
				Object.defineProperty(twin, "k", { value: 1, writable: false, configurable: true });
				Object.defineProperty(node, "k", { configurable: false });
				Object.defineProperty(twin, "k", { configurable: false });
				// The node's description is the plain object's: writable stays false.
				expect(describeMember(node, "k")).toEqual(describeMember(twin, "k"));
				expect(describeMember(node, "k")).toEqual({ value: 1, writable: false, enumerable: false, configurable: false });
				// A write stays refused, as the twin's is, and the value holds.
				expect(() => {
					node.k = 2;
				}).toThrow(TypeError);
				expect(() => {
					twin.k = 2;
				}).toThrow(TypeError);
				expect(node.k).toBe(1);
			});
		});

		it("sealing the node keeps a read-only member read-only", async () => {
			await withinShape(async () => {
				await api.data.obj;
				const node = api.data.obj;
				const twin = { plain: 1 };
				Object.defineProperty(node, "s", { value: 1, writable: false, configurable: true });
				Object.defineProperty(twin, "s", { value: 1, writable: false, configurable: true });
				Object.seal(node);
				Object.seal(twin);
				// Sealing keeps the member's writability as it was, as it does on the plain object, and keeps a
				// writable member writable.
				expect(describeMember(node, "s")).toEqual(describeMember(twin, "s"));
				expect(describeMember(node, "s")).toEqual({ value: 1, writable: false, enumerable: false, configurable: false });
				expect(describeMember(node, "plain")).toEqual(describeMember(twin, "plain"));
				expect(() => {
					node.s = 2;
				}).toThrow(TypeError);
				expect(() => {
					twin.s = 2;
				}).toThrow(TypeError);
				expect(node.s).toBe(1);
			});
		});
	});
}
