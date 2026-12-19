/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/assigned-object-fixed-object-members.test.vitest.mjs
 *	@Date: 2026-12-18T09:00:00-08:00 (1797699600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T09:00:00-08:00 (1797699600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Object-valued fixed members of an assigned object stay under the permission rules, and the view of a run and the node describe them as plain JS does.
 * @description
 * A read-only, non-configurable member holding an object is read, described and listed under the rules while the permission system is on;
 * a member the rules deny is not handed out and the host's object is not written through it. A writable, non-configurable member is fixed
 * read-only through a run's view as plain JS allows, and an accessor member is described with the node's getter, not the object's own.
 *
 * Fixture (written at run time): `ns/file.mjs` and `ops.mjs`, whose leaves read the node through `self`.
 *
 * @module tests/vitests/suites/core/assigned-object-fixed-object-members
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "assigned-object-fixed-object-members");
const BASE = path.join(ROOT, "api");

const OPS_SOURCE = `import { self } from "@cldmv/slothlet/runtime";

const attempt = (fn) => {
	try {
		return { ok: fn() };
	} catch (error) {
		return { threw: error.constructor.name };
	}
};

export async function reach() {
	const box = await self.ns.box;
	return {
		read: attempt(() => box.sec.x),
		described: attempt(() => Object.getOwnPropertyDescriptor(box, "sec")?.value?.x),
		describedAll: attempt(() => Object.getOwnPropertyDescriptors(box).sec?.value?.x),
		entries: attempt(() => Object.entries(box).find(([key]) => key === "sec")?.[1]?.x),
		write: attempt(() => {
			const held = Object.getOwnPropertyDescriptor(box, "sec")?.value;
			if (held) held.x = 99;
			return held === undefined ? "none" : "held";
		}),
		writeThrough: attempt(() => {
			box.sec.x = 99;
			return "wrote";
		})
	};
}
`;

beforeAll(() => {
	mkdirSync(path.join(BASE, "ns"), { recursive: true });
	writeFileSync(path.join(BASE, "ns", "file.mjs"), `export default { held: { a: 1 } };\n`);
	writeFileSync(path.join(BASE, "ops.mjs"), OPS_SOURCE);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

const denyRules = {
	member: [{ caller: "ops.**", target: "ns.box.sec", effect: "deny" }],
	object: [{ caller: "ops.**", target: "ns.box.**", effect: "deny" }],
	write: [{ caller: "ops.**", target: "ns.box.sec.**:write", effect: "deny" }]
};

/**
 * @param {string} permission - `"off"`, `"on"` or `"disabled"`.
 * @param {object[]} [rules] - Rules added while on.
 * @returns {object} The options.
 */
function permissionOptions(permission, rules = []) {
	if (permission === "on")
		return {
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "**", target: "capability:code", effect: "allow" }, ...rules] }
		};
	if (permission === "disabled") return { permissions: { mode: "disabled" } };
	return {};
}

describe.each(configs)("object-valued fixed members of an assigned object ($mode, $runtime)", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
	});

	describe("a denied object member", () => {
		describe.each(Object.keys(denyRules))("rule on the %s", (kind) => {
			it("is not read, described, listed or written through, and the host's object stays as it was", async () => {
				const orig = {};
				Object.defineProperty(orig, "sec", { value: { x: 1 }, enumerable: true });
				api = await slothlet({ base: BASE, mode, runtime, silent: true, ...permissionOptions("on", denyRules[kind]) });
				api.ns.box = orig;
				const seen = await api.ops.reach();
				const leaked = (answer) => answer.ok === 1 || answer.ok === 99;
				if (kind !== "write") {
					expect(leaked(seen.read)).toBe(false);
					expect(leaked(seen.described)).toBe(false);
					expect(leaked(seen.describedAll)).toBe(false);
					expect(leaked(seen.entries)).toBe(false);
				}
				expect(seen.write.ok === "held" && kind !== "write" ? "handed" : "ok").toBe("ok");
				expect(seen.writeThrough.ok).toBeUndefined();
				expect(orig.sec.x).toBe(1);
			});
		});

		it.each(["off", "disabled"])("is read as plain JS reads it with permissions %s", async (permission) => {
			const orig = {};
			Object.defineProperty(orig, "sec", { value: { x: 1 }, enumerable: true });
			api = await slothlet({ base: BASE, mode, runtime, silent: true, ...permissionOptions(permission) });
			api.ns.box = orig;
			const seen = await api.ops.reach();
			expect(seen.read).toEqual({ ok: 1 });
			expect(seen.described).toEqual({ ok: 1 });
		});
	});

	describe.each(["off", "on", "disabled"])("permissions %s", (permission) => {
		it("fixes a writable, non-configurable member read-only through a run's view", async () => {
			const orig = {};
			Object.defineProperty(orig, "w", { value: 1, writable: true, enumerable: true });
			const twin = {};
			Object.defineProperty(twin, "w", { value: 1, writable: true, enumerable: true });
			const plain = Reflect.defineProperty(twin, "w", { writable: false });
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...permissionOptions(permission, [{ caller: "**", target: "ns.**", effect: "allow" }])
			});
			api.ns.wbox = orig;
			const answer = await api.slothlet.context.run.self({}, async (view) => {
				try {
					return { ok: Reflect.defineProperty(await view.ns.wbox, "w", { writable: false }) };
				} catch (error) {
					return { threw: error.constructor.name };
				}
			});
			expect(answer).toEqual({ ok: plain });
		});

		it("fixes a writable, non-configurable member read-only through the node", async () => {
			const orig = {};
			Object.defineProperty(orig, "w", { value: 1, writable: true, enumerable: true });
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...permissionOptions(permission, [{ caller: "**", target: "ns.**", effect: "allow" }])
			});
			api.ns.wbox = orig;
			const node = await api.ns.wbox;
			expect(Reflect.defineProperty(node, "w", { writable: false })).toBe(true);
			expect(Object.getOwnPropertyDescriptor(node, "w")).toMatchObject({ writable: false, configurable: false, value: 1 });
		});

		it("describes an accessor member with the node's getter, not the object's own", async () => {
			const orig = {};
			const getter = function () {
				return 7;
			};
			Object.defineProperty(orig, "g", { get: getter, enumerable: true });
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...permissionOptions(permission, [{ caller: "**", target: "ns.**", effect: "allow" }])
			});
			api.ns.gbox = orig;
			const node = await api.ns.gbox;
			expect(Object.getOwnPropertyDescriptor(node, "g").get === getter).toBe(false);
			expect(node.g).toBe(7);
			const inRun = await api.slothlet.context.run.self({}, async (view) => {
				const held = Object.getOwnPropertyDescriptor(await view.ns.gbox, "g");
				return { same: held.get === getter, value: (await view.ns.gbox).g };
			});
			expect(inRun).toEqual({ same: false, value: 7 });
		});
	});
});
