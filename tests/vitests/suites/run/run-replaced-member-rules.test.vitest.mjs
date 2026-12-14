/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-replaced-member-rules.test.vitest.mjs
 *	@Date: 2026-12-14T00:00:00-08:00 (1797235200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T00:00:00-08:00 (1797235200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run reads a member the instance replaced after the run started, and the path beneath it, as the rules say.
 * @description
 * A run reads the instance as it was when it started. A member the host replaces after that is read as it was, and the
 * rules of the member's path apply to what the run reads there as they did before the replace: what the reader could not
 * read at the run's start it still cannot read, and what it could read it reads as it was.
 *
 * Plain JS is the reference for the values: a run that started before the replace reads the old object. Each row reads
 * the same members before and after the replace, in the same run, and expects the same answers.
 *
 * Fixture (written at run time): `data/data.mjs`, `obj` (with `deep.deeper`, `deep.open` and `other`) and `fresh()`;
 * `user/user.mjs`, `read()` (reads the members several ways, each answer kept or its refusal).
 * @module tests/vitests/suites/run/run-replaced-member-rules
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-replaced-member-rules");

/**
 * Write the fixture into a folder of its own: the module's objects are shared by every instance that loads the same
 * file, so each load gets files of its own and no row sees what another changed.
 * @param {number} id - The load's number.
 * @returns {string} The folder.
 */
function writeFixture(id) {
	const BASE = path.join(ROOT, `api-${id}`);
	mkdirSync(path.join(BASE, "data"), { recursive: true });
	mkdirSync(path.join(BASE, "user"), { recursive: true });
	writeFileSync(
		path.join(BASE, "data", "data.mjs"),
		[
			"export const obj = { deep: { deeper: { q: 1, r: { s: 2 } }, open: { a: 1 } }, other: { z: 1 } };",
			"export function fresh() {",
			"\treturn { deep: { deeper: { q: 9, r: { s: 8 } }, open: { a: 2 } }, other: { z: 2 } };",
			"}"
		].join("\n") + "\n"
	);
	writeFileSync(
		path.join(BASE, "user", "user.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"const attempt = (fn) => {",
			"\ttry {",
			"\t\treturn fn();",
			"\t} catch (error) {",
			"\t\treturn `refused:${error.code ?? error.name}`;",
			"\t}",
			"};",
			"export function read() {",
			"\treturn {",
			"\t\tmember: attempt(() => self.data.obj.deep.deeper.q),",
			"\t\tbelow: attempt(() => self.data.obj.deep.deeper.r.s),",
			"\t\tkeys: attempt(() => Object.keys(self.data.obj.deep.deeper)),",
			'\t\tdescriptor: attempt(() => Object.getOwnPropertyDescriptor(self.data.obj.deep.deeper, "q")?.value),',
			"\t\tjson: attempt(() => JSON.stringify(self.data.obj.deep)),",
			"\t\tspread: attempt(() => ({ ...self.data.obj.deep.deeper })),",
			"\t\topen: attempt(() => self.data.obj.deep.open.a)",
			"\t};",
			"}"
		].join("\n") + "\n"
	);
	return BASE;
}

let loads = 0;

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/**
 * The permission settings a row runs under.
 * @type {Record<string, object|undefined>}
 */
const RULES = {
	"a deny on the path": {
		policy: "allow",
		rules: [{ caller: "user.**", target: "data.obj.deep.deeper.**", effect: "deny" }]
	},
	"an allow on the path": {
		policy: "deny",
		rules: [
			{ caller: "user.**", target: "data.**", effect: "allow" },
			{ caller: "**", target: "user.**", effect: "allow" }
		]
	},
	"the permission system off": undefined
};

/**
 * What the host replaces, and how. A replaced parent that held plain data is answered in every way exactly as before; a
 * replaced grandparent or root member is a node the instance dropped, whose listing and descriptor answers are held to
 * the values only (what the rules deny is not shown), see {@link answersMatch}.
 * @type {Record<string, {replace: function(object): void, exact: boolean}>}
 */
const REPLACES = {
	"the parent": {
		replace: (api) => {
			api.data.obj.deep = api.data.fresh().deep;
		},
		exact: true
	},
	"the grandparent": {
		replace: (api) => {
			api.data.obj = api.data.fresh();
		},
		exact: false
	},
	"the root member": {
		replace: (api) => {
			api.data = { obj: api.data.fresh(), fresh: api.data.fresh };
		},
		exact: false
	}
};

/**
 * Whether what a run reads after the replace matches what it read before: every answer, or for a dropped node the
 * answers that carry values (the member reads, `open`) and none showing what was denied.
 * @param {object} before - The answers before.
 * @param {object} after - The answers after.
 * @param {boolean} exact - Whether every answer has to match.
 * @returns {void}
 */
function answersMatch(before, after, exact) {
	if (exact) {
		expect(after).toEqual(before);
		return;
	}
	expect(after.member).toEqual(before.member);
	expect(after.below).toEqual(before.below);
	expect(after.open).toEqual(before.open);
}

/**
 * Open a run that holds until released, and read in it before and after `change` runs on the host.
 * @param {object} api - The api.
 * @param {object} options - The run's options.
 * @param {function(): void} change - The host's change, made outside the run.
 * @param {function(object): Promise<*>} [inner] - A read made in a run opened inside the first, before the change.
 * @returns {Promise<{before: object, after: object, nested: *}>} The answers.
 */
async function readAcross(api, options, change, inner) {
	let release;
	const gate = new Promise((resolve) => {
		release = resolve;
	});
	let started;
	const open = new Promise((resolve) => {
		started = resolve;
	});
	const run = api.slothlet.context.run(options, async () => {
		const before = await api.user.read();
		const nested = inner === undefined ? null : await inner(api);
		started();
		await gate;
		const after = await api.user.read();
		return { before, after, nested };
	});
	await open;
	try {
		change();
	} catch (error) {
		release();
		await run.catch(() => {});
		throw error;
	}
	release();
	return run;
}

describe.each(CONFIGS)("a run reads a replaced member's deeper path as its rules say ($mode, $runtime)", ({ mode, runtime }) => {
	describe.each(Object.entries(RULES))("with %s", (_label, permissions) => {
		/**
		 * Load the fixture under this row's settings.
		 * @returns {Promise<object>} The api.
		 */
		const load = async () => {
			const api = await slothlet({
				base: writeFixture(loads++),
				silent: true,
				mode,
				runtime,
				...(permissions === undefined ? {} : { permissions })
			});
			await api.user;
			await api.data;
			return api;
		};

		describe.each(Object.entries(REPLACES))("the host replacing %s", (_what, { replace, exact }) => {
			it("answers every way of reading as it did before the replace", async () => {
				const api = await load();
				try {
					const { before, after } = await readAcross(api, {}, () => replace(api));
					answersMatch(before, after, exact);
					if (permissions === RULES["a deny on the path"]) {
						expect(before.member).toMatch(/^refused:/);
						expect(before.below).toMatch(/^refused:/);
						expect(after.member).toMatch(/^refused:/);
						expect(after.below).toMatch(/^refused:/);
						expect(after.descriptor).not.toBe(1);
						expect(after.json).not.toContain('"q"');
						expect(after.json).not.toContain('"s"');
						expect(JSON.stringify(after.spread)).not.toContain('"q"');
						expect(JSON.stringify(after.spread)).not.toContain('"s"');
						expect(after.keys).not.toContain("q");
					} else {
						expect(after.member).toBe(1);
						expect(after.below).toBe(2);
						expect(after.open).toBe(1);
					}
				} finally {
					await api.shutdown();
				}
			});

			it("answers the same in a run opened inside it before the replace", async () => {
				const api = await load();
				try {
					const innerRead = (host) => host.slothlet.context.run({}, async () => host.user.read());
					const { before, after, nested } = await readAcross(api, {}, () => replace(api), innerRead);
					answersMatch(before, after, exact);
					answersMatch(before, nested, exact);
				} finally {
					await api.shutdown();
				}
			});
		});

		it("answers the same under partial isolation", async () => {
			const api = await load();
			try {
				const { before, after } = await readAcross(api, { isolation: "partial" }, () => REPLACES["the parent"].replace(api));
				expect(after).toEqual(before);
			} finally {
				await api.shutdown();
			}
		});
	});
});
