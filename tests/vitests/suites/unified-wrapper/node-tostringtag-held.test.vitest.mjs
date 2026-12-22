/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/node-tostringtag-held.test.vitest.mjs
 *	@Date: 2026-12-22T04:46:44-08:00 (1797943604)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T05:56:01-08:00 (1797947761)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A node's `Symbol.toStringTag` read answers the tag its value holds (#2059).
 *
 * A value that holds the tag — a default-export object, a named-export object, or a class instance whose class
 * holds a getter on its prototype — is answered with the tag it holds, as plain JS answers the value: the read
 * runs the getter, and `Object.prototype.toString` and `String()` label the value with it. The rows compare the
 * host's read, a module's read and a run's read against the plain twin's, in eager/lazy × async/live ×
 * precise/fast and with permissions off.
 * @module tests/vitests/suites/unified-wrapper/node-tostringtag-held
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import util from "node:util";
import { resolve } from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_2059_tostringtag");

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["precise", "fast"].map((attribution) => ({ mode, runtime, attribution })))
);
const OFF_CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime, attribution: "off" })));

class Tagged {
	constructor() {
		this.c = 3;
	}
	get [Symbol.toStringTag]() {
		return "G";
	}
}

const twins = {
	box: { [Symbol.toStringTag]: "T", a: 1 },
	named: { [Symbol.toStringTag]: "N", b: 2 },
	inst: new Tagged(),
	thing: { [Symbol.toStringTag]: "N", b: 2 }
};

/** The plain twin of the fixture's module Proxy: the same traps over a fresh target, keeping its own record. */
function makeProxyTwin() {
	const seen = [];
	const proxy = new Proxy(
		{ a: 1 },
		{
			get(t, k, r) {
				seen.push(`get:${String(k)}`);
				return Reflect.get(t, k, r);
			},
			has(t, k) {
				seen.push(`has:${String(k)}`);
				return Reflect.has(t, k);
			},
			ownKeys(t) {
				seen.push("ownKeys");
				return Reflect.ownKeys(t);
			},
			getOwnPropertyDescriptor(t, k) {
				seen.push(`gopd:${String(k)}`);
				return Reflect.getOwnPropertyDescriptor(t, k);
			},
			getPrototypeOf(t) {
				seen.push("getPrototypeOf");
				return Reflect.getPrototypeOf(t);
			}
		}
	);
	return { seen, proxy };
}

const tagOf = (value) => value[Symbol.toStringTag];
const labelOf = (value) => Object.prototype.toString.call(value);
const stringOf = (value) => String(value);

describe.each(CONFIGS.concat(OFF_CONFIGS))(
	"a node's Symbol.toStringTag read answers the tag its value holds (#2059) — $mode/$runtime/$attribution",
	({ mode, runtime, attribution }) => {
		const options = { base: FIXTURE, mode, runtime, silent: true };
		if (attribution !== "off") options.permissions = { policy: "allow", caller: { attribution }, rules: [] };
		const label = attribution;
		let api;

		afterEach(async () => {
			if (api) {
				await api.shutdown();
				api = null;
			}
		});

		it("the host's read, label and String answer what the plain twin's do", async () => {
			api = await slothlet(options);
			for (const name of ["box", "named", "inst", "thing"]) {
				const node = name === "thing" ? api.thing.thing : api[name];
				expect(tagOf(node), `${name} tag (${label})`).toBe(tagOf(twins[name]));
				expect(labelOf(node), `${name} label (${label})`).toBe(labelOf(twins[name]));
				expect(stringOf(node), `${name} String (${label})`).toBe(stringOf(twins[name]));
			}
		});

		it("a module's read, label and String answer what the plain twin's do", async () => {
			api = await slothlet(options);
			const reads = await api.reader.readTags();
			for (const name of ["box", "named", "inst", "thing"]) {
				expect(reads[`${name}Tag`], `${name} tag (${label})`).toBe(tagOf(twins[name]));
				expect(reads[`${name}ToString`], `${name} label (${label})`).toBe(labelOf(twins[name]));
				expect(reads[`${name}String`], `${name} String (${label})`).toBe(stringOf(twins[name]));
			}
		});

		it("a run's read answers what the plain twin's does", async () => {
			api = await slothlet(options);
			const reads = await api.slothlet.context.run({}, () => ({
				boxTag: api.box[Symbol.toStringTag],
				namedTag: api.named[Symbol.toStringTag],
				instTag: api.inst[Symbol.toStringTag],
				thingTag: api.thing.thing[Symbol.toStringTag]
			}));
			for (const name of ["box", "named", "inst", "thing"]) {
				expect(reads[`${name}Tag`], `${name} tag in a run (${label})`).toBe(tagOf(twins[name]));
			}
		});

		it("a module Proxy node's read answers what the plain Proxy's does, and runs its get trap for the symbol once", async () => {
			api = await slothlet(options);
			const { seen, proxy } = makeProxyTwin();
			const read = tagOf(proxy);
			expect(read, `plain proxy tag (${label})`).toBeUndefined();
			expect(tagOf(api.px), `proxy node tag (${label})`).toBe(read);
			expect(seen.filter((trap) => trap === `get:${String(Symbol.toStringTag)}`).length, `plain get count (${label})`).toBe(1);
			const nodeLog = api.px.log;
			const start = nodeLog.length;
			expect(tagOf(api.px), `proxy node tag again (${label})`).toBe(read);
			expect(nodeLog.slice(start).filter((trap) => trap === `get:${String(Symbol.toStringTag)}`).length, `node get count (${label})`).toBe(
				1
			);
			const moduleRead = await api.reader.readProxyTag();
			expect(moduleRead.tag, `module read (${label})`).toBe(read);
			expect(moduleRead.traps.filter((trap) => trap === `get:${String(Symbol.toStringTag)}`).length, `module get count (${label})`).toBe(1);
		});

		it("the host's print shows the tag the value holds, as the plain twin's print does", async () => {
			api = await slothlet(options);
			for (const name of ["box", "named", "inst"]) {
				expect(util.inspect(api[name]), `${name} print (${label})`).toBe(util.inspect(twins[name]));
			}
		});
	}
);
