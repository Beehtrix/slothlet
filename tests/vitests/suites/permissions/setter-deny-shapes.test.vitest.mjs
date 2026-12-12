/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/setter-deny-shapes.test.vitest.mjs
 *	@Date: 2026-12-12T07:25:01-08:00 (1797089101)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T07:25:01-08:00 (1797089101)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write to a setter is decided by the rules of its path as a write to a data member is, on every shape of
 * object and in every kind of run (#1361).
 *
 * @description
 * Fixture `api_test_setter_deny_shapes`: mount `m` holds an object a file exports by default (`def`), one it exports by
 * name (`named.obj`), one inside its default export (`holder.obj`), and an instance of a class that holds its accessors on
 * the prototype, by default (`inst`) and by name (`ninst.obj`). Each object has a data member `d`, a getter and setter pair
 * `sx` and a setter alone `so`; the setters write `store`. Mount `g` is a guest module. `m.act` is another file of the
 * mount that owns the objects; `g.act` is the guest, with or without a write grant.
 *
 * Expected answers come from `docs/PERMISSIONS.md`, "Write Permissions": a write is refused with `PERMISSION_DENIED` by a
 * deny with no suffix, `:read`, `:access`, `:write` or `:full` on the member's path, and a `:call` deny leaves it alone; a
 * module without a write grant is held to ownership first (`LOOSE_SET_NOT_OWNED`) unless the deny is itself a write rule
 * (`:write`, `:full`). The data member `d` answers the same for each rule, so every row also checks the setters against it.
 * A refused write changes nothing: not the object in the flow it ran in, and not the instance.
 *
 * The flows: none, a full run opened by the host, a partial run opened by the host, and a run the module opens itself
 * (`self.slothlet.context.run.self`).
 * @module tests/vitests/suites/permissions/setter-deny-shapes
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_setter_deny_shapes");

const DENIED = "PERMISSION_DENIED";
const NOT_OWNED = "LOOSE_SET_NOT_OWNED";

const SHAPES = [
	{ name: "a file's default export", path: ["m", "def"], instance: false },
	{ name: "an object exported by name", path: ["m", "named", "obj"], instance: false },
	{ name: "an object inside a default export", path: ["m", "holder", "obj"], instance: false },
	{ name: "a class instance, default export", path: ["m", "inst"], instance: true },
	{ name: "a class instance, exported by name", path: ["m", "ninst", "obj"], instance: true }
];
const MEMBERS = ["d", "sx", "so"];
const ROUTES = ["assign", "reflect", "define", "delete"];
const SUFFIXES = ["", ":read", ":write", ":call", ":access", ":full"];

const WHO = {
	owner: { caller: "m.act.**", leaf: (api) => api.m.act, grant: false, table: owned() },
	"guest with a write grant": { caller: "g.act.**", leaf: (api) => api.g.act, grant: true, table: owned() },
	"guest without a write grant": {
		caller: "g.act.**",
		leaf: (api) => api.g.act,
		grant: false,
		table: { "": NOT_OWNED, ":read": NOT_OWNED, ":write": DENIED, ":call": NOT_OWNED, ":access": NOT_OWNED, ":full": DENIED }
	}
};

/**
 * What a module that may write answers for each suffix of a deny on the member's path.
 * @returns {Record<string, string>} Suffix to answer.
 */
function owned() {
	return { "": DENIED, ":read": DENIED, ":write": DENIED, ":call": "ok", ":access": DENIED, ":full": DENIED };
}

const FLOWS = {
	none: (api, who, args) => who.leaf(api).act(...args),
	"a full run the host opens": (api, who, args) =>
		api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => who.leaf(api).act(...args) }),
	"a partial run the host opens": (api, who, args) =>
		api.slothlet.context.scope({ context: {}, isolation: "partial", fn: () => who.leaf(api).act(...args) }),
	"a run the module opens itself": (api, who, args) => who.leaf(api).inRun(...args)
};

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/**
 * Every member of every shape, as a list of `{ shape, member, path }`.
 * @returns {Array<{shape: object, member: string, path: string}>} The targets.
 */
const targets = () => SHAPES.flatMap((shape) => MEMBERS.map((member) => ({ shape, member, path: [...shape.path, member].join(".") })));

/**
 * The routes a member can be written by: an inherited accessor is not the instance's own to delete.
 * @param {{shape: object, member: string}} target - The target.
 * @returns {string[]} Routes.
 */
const routesOf = ({ shape, member }) => (shape.instance && member !== "d" ? ROUTES.filter((route) => route !== "delete") : ROUTES);

describe.each(matrix)("a write to a setter, as to a data member > $mode / $runtime", ({ mode, runtime }) => {
	/**
	 * Boot the fixture under `rules` and `policy`, with every member loaded.
	 * @param {Array<object>} rules - The rules.
	 * @param {string} policy - `allow` or `deny`.
	 * @returns {Promise<object>} The api.
	 */
	const boot = async (rules, policy) => {
		const api = await slothlet({ base: FIXTURE + "/none", mode, runtime, silent: true, permissions: { mode: "on", policy, rules } });
		await api.slothlet.api.add("m", FIXTURE + "/mod", { id: "m" });
		await api.slothlet.api.add("g", FIXTURE + "/guest", { id: "g" });
		for (const { shape, member } of targets()) {
			let node = api;
			for (const key of shape.path) node = await node[key];
			await node[member === "d" ? "d" : "store"];
		}
		await api.m.act.act;
		await api.g.act.act;
		return api;
	};

	/**
	 * Run every member of every shape through every route in a flow, and answer what differs from `expected`.
	 * @param {object} api - The api.
	 * @param {object} who - A caller of `WHO`.
	 * @param {function(string, object): (string|null)} expected - The answer wanted for a member of a shape, null to only
	 *   compare the setters with the data member.
	 * @param {function(object, string[]): Promise<string>} flow - The flow.
	 * @param {{routes?: string[], compare?: boolean}} [options] - The routes to write by, and whether the setters are also
	 *   compared with the data member.
	 * @returns {Promise<string[]>} A line for each answer that differs.
	 */
	const differences = async (api, who, expected, flow, { routes = ROUTES, compare = true } = {}) => {
		const out = [];
		for (const shape of SHAPES) {
			for (const route of routes) {
				const seen = {};
				for (const member of MEMBERS) {
					if (!routesOf({ shape, member }).includes(route)) continue;
					const got = JSON.parse(await flow(api, who, [shape.path.slice(), member, route]));
					seen[member] = got;
					const want = expected(shape, member);
					if (want !== null && got.code !== want) out.push(`${shape.name} / ${member} / ${route}: got ${got.code}, want ${want}`);
					if (want !== null && want !== "ok" && got.after !== 1 && got.after !== "unreadable")
						out.push(`${shape.name} / ${member} / ${route}: refused but holds ${got.after}`);
					if (want === "ok" && (route === "assign" || route === "reflect") && got.after !== 5 && got.after !== "unreadable")
						out.push(`${shape.name} / ${member} / ${route}: allowed but holds ${got.after}`);
				}
				for (const member of MEMBERS) {
					if (compare && seen[member] && seen.d && seen[member].code !== seen.d.code)
						out.push(`${shape.name} / ${member} / ${route}: ${seen[member].code}, the data member answers ${seen.d.code}`);
				}
			}
		}
		return out;
	};

	/**
	 * What the instance holds once the flows are over: a refused write left every object as it was.
	 * @param {object} api - The api.
	 * @returns {Promise<string[]>} A line for each object changed.
	 */
	const changed = async (api) => {
		const out = [];
		for (const { shape, member } of targets()) {
			let node = api;
			for (const key of shape.path) node = await node[key];
			const held = await node[member === "d" ? "d" : "store"];
			if (held !== 1) out.push(`${shape.path.join(".")}.${member}: holds ${held}`);
		}
		return out;
	};

	describe.each(Object.entries(WHO))("%s", (whoName, who) => {
		describe.each(SUFFIXES)("a deny %j on the member's path", (suffix) => {
			let api;
			beforeAll(async () => {
				const rules = [
					...(who.grant ? [{ caller: who.caller, target: "m.**:write", effect: "allow" }] : []),
					...targets().map(({ path }) => ({ caller: who.caller, target: path + suffix, effect: "deny" }))
				];
				api = await boot(rules, "allow");
			});
			afterAll(async () => {
				await api?.shutdown?.();
			});

			it.each(Object.keys(FLOWS))("%s", async (flowName) => {
				const found = await differences(api, who, () => who.table[suffix], FLOWS[flowName]);
				expect(found.join("\n")).toBe("");
			});

			it("leaves the instance as it was when the write is refused", async () => {
				if (who.table[suffix] === "ok") return;
				expect((await changed(api)).join("\n")).toBe("");
			});
		});

		// No rule names the member: the module's own standing decides, as it does for the data member. A module in its own mount
		// without a write grant owns nothing of the mount that holds the objects.
		describe("no rule naming the member", () => {
			let api;
			beforeAll(async () => {
				api = await boot(who.grant ? [{ caller: who.caller, target: "m.**:write", effect: "allow" }] : [], "allow");
			});
			afterAll(async () => {
				await api?.shutdown?.();
			});

			it.each(Object.keys(FLOWS))("%s", async (flowName) => {
				const want = whoName === "guest without a write grant" ? NOT_OWNED : "ok";
				expect((await differences(api, who, () => want, FLOWS[flowName])).join("\n")).toBe("");
			});

			it("leaves the instance as it was when the write is refused", async () => {
				if (whoName !== "guest without a write grant") return;
				expect((await changed(api)).join("\n")).toBe("");
			});
		});

		// A deny on the object itself: the setter is refused, as writing it needs the right to call the object that holds it. A
		// data member beneath a file's default export stays writable, as the deny on the exact path of a file does not cover what
		// is beneath it; an object a file exports is data of the module, and a deny naming it covers what it holds.
		describe("a deny on the object holding the member", () => {
			let api;
			beforeAll(async () => {
				const rules = [
					...(who.grant ? [{ caller: who.caller, target: "m.**:write", effect: "allow" }] : []),
					...SHAPES.map(({ path }) => ({ caller: who.caller, target: path.join("."), effect: "deny" }))
				];
				api = await boot(rules, "allow");
			});
			afterAll(async () => {
				await api?.shutdown?.();
			});

			(whoName === "guest without a write grant" ? it.skip : it).each(Object.keys(FLOWS))("%s", async (flowName) => {
				const want = (shape, member) => (member === "d" && shape.path.length === 2 ? "ok" : DENIED);
				const found = await differences(api, who, want, FLOWS[flowName], { routes: ["assign", "reflect"], compare: false });
				expect(found.join("\n")).toBe("");
			});
		});

		// An allow on the member beneath a deny of everything below its object, and the default policy deny.
		describe.each([
			["an allow on the member beneath a deny of the object's members", "allow"],
			["policy deny with an allow on each member", "deny"],
			["policy deny with no rule on the members", "deny"]
		])("%s", (title, policy) => {
			let api;
			beforeAll(async () => {
				const open = [
					{ caller: who.caller, target: "slothlet.**", effect: "allow" },
					{ caller: who.caller, target: who.caller.replace(".**", "") + ".**", effect: "allow" }
				];
				const rules = [
					...(who.grant ? [{ caller: who.caller, target: "m.**:write", effect: "allow" }] : []),
					...(policy === "deny" ? open : []),
					...(title.startsWith("an allow")
						? SHAPES.map(({ path }) => ({ caller: who.caller, target: path.join(".") + ".**", effect: "deny" }))
						: []),
					...(title.startsWith("an allow") || title.endsWith("each member")
						? targets().map(({ path }) => ({ caller: who.caller, target: path, effect: "allow" }))
						: [])
				];
				api = await boot(rules, policy);
			});
			afterAll(async () => {
				await api?.shutdown?.();
			});

			// Writing a setter needs the right to call the object that holds it, which none of these rules gives (a deny of everything
			// below the object, or policy deny): the setters are refused where the module may write at all, whatever the rule on the
			// member itself. The data member is not asserted here.
			it.each(Object.keys(FLOWS))("%s", async (flowName) => {
				const refused = whoName === "guest without a write grant" ? NOT_OWNED : DENIED;
				const want = (_shape, member) => (member === "d" ? null : refused);
				expect((await differences(api, who, want, FLOWS[flowName], { compare: false })).join("\n")).toBe("");
			});
		});
	});
});
