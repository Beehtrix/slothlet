/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-held-closure-reloads.test.vitest.mjs
 *	@Date: 2026-12-21T20:29:22-08:00 (1797913762)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T21:53:02-08:00 (1797918782)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A closure a module handed out keeps reading `self` however often its file is reloaded (#2019).
 *
 * @description
 * Fixture (written at run time): `ns/m.mjs` exporting `hand()` — a function returning a closure that calls
 * `self.ns.m.value()` — and `value()`, and, on its first load only, a timer whose callback reads the same member.
 * The closure the first generation's `hand()` handed out is held by the host, then the module is reloaded many
 * times. The held closure answers 2 after 1, 40, 100 and 200 reloads, in eager mode as in lazy mode, on both
 * runtimes, with the permission system off and on (`"precise"` and `"fast"` attribution), and called inside a
 * `context.run()` as well as from the host plain. The first generation's timer closure keeps answering 2 the same
 * way.
 * @module tests/vitests/suites/lazy/lazy-held-closure-reloads
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "lazy-held-closure-reloads");
const BASE = path.join(ROOT, "api");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "ns"), { recursive: true });
	writeFileSync(
		path.join(BASE, "ns", "m.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"// The timer the first generation registers once: its callback is code of that generation,",
			"// kept across the reloads the way the held closure is.",
			"if (!globalThis.__h2019timerHandle) {",
			"\tglobalThis.__h2019timerAnswer = undefined;",
			"\tglobalThis.__h2019timerHandle = setInterval(() => {",
			"\t\ttry {",
			"\t\t\tglobalThis.__h2019timerAnswer = self.ns.m.value();",
			"\t\t} catch (error) {",
			"\t\t\tglobalThis.__h2019timerAnswer = `threw ${error?.code ?? error?.message}`;",
			"\t\t}",
			"\t}, 5);",
			"}",
			"export function hand() {",
			"\treturn () => self.ns.m.value();",
			"}",
			"export function value() {",
			"\treturn 2;",
			"}"
		].join("\n") + "\n"
	);
});

afterAll(() => {
	if (globalThis.__h2019timerHandle) {
		clearInterval(globalThis.__h2019timerHandle);
		delete globalThis.__h2019timerHandle;
	}
	delete globalThis.__h2019timerAnswer;
	rmSync(ROOT, { recursive: true, force: true });
});

const runtimes = ["async", "live"];
const attributions = [
	{ label: "permissions off", permissions: undefined },
	{ label: "precise", permissions: { mode: "on", caller: { attribution: "precise" } } },
	{ label: "fast", permissions: { mode: "on", caller: { attribution: "fast" } } }
];

const configs = ["eager", "lazy"].flatMap((mode) =>
	runtimes.flatMap((runtime) =>
		attributions.map(({ label, permissions }) => ({ mode, runtime, permissions, name: `${mode} / ${runtime} / ${label}` }))
	)
);

const RELOAD_COUNTS = [1, 40, 100, 200];

/**
 * Hold the first generation's closure, reload the module to each count, and record what the held closure, the same
 * call inside a `context.run()`, and the first generation's timer answered after it.
 * @param {object} config - The suite's config.
 * @returns {Promise<{held: Map<number, string>, insideRun: Map<number, string>, timer: Map<number, string>, shutdown: function(): Promise<void>>}> The answers by reload count.
 */
async function answersAcrossReloads({ mode, runtime, permissions }) {
	const api = await slothlet({ base: BASE, mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
	await api.ns.m;
	const held = await api.ns.m.hand();
	const heldAnswers = new Map();
	const insideRunAnswers = new Map();
	const timerAnswers = new Map();
	// A lazy member's call answers a promise (the materialization), an eager one the value: await either, so the
	// row records what the call answers, never the promise object itself.
	const read = async () => {
		try {
			return String(await held());
		} catch (error) {
			return `threw ${error?.code ?? error?.message}`;
		}
	};
	let done = 0;
	for (const count of RELOAD_COUNTS) {
		while (done < count) {
			await api.slothlet.api.reload("ns.m");
			done++;
		}
		heldAnswers.set(count, await read());
		insideRunAnswers.set(count, await api.slothlet.context.run({ tag: "h2019" }, read));
		// The timer fires every few milliseconds; wait for its next answer rather than a fixed gap, so the row
		// depends on the timer having answered, never on how long that took. The bound only stops a broken
		// callback from hanging the run: what it recorded then is what the row asserts and fails on.
		for (let waited = 0; waited < 400 && globalThis.__h2019timerAnswer !== "2"; waited += 5) {
			await new Promise((resolve) => setTimeout(resolve, 5));
		}
		timerAnswers.set(count, String(globalThis.__h2019timerAnswer));
	}
	return {
		held: heldAnswers,
		insideRun: insideRunAnswers,
		timer: timerAnswers,
		shutdown: async () => {
			await api.slothlet.shutdown().catch(() => {});
		}
	};
}

// The apis are shut down once, after the whole file: the timer the first config's module registered reads through
// that config's runtime for as long as the file runs, so an api closed early would turn the timer's answers into
// the refusal a dead runtime gives and fail every later config's timer row.
const shutdowns = [];
afterAll(async () => {
	for (const shutdown of shutdowns) await shutdown();
});

describe.each(configs)("a closure a module handed out answers through reloads > $name", ({ mode, runtime, permissions }) => {
	let answers = null;

	beforeAll(async () => {
		answers = await answersAcrossReloads({ mode, runtime, permissions });
	});

	afterAll(() => {
		if (answers) shutdowns.push(answers.shutdown);
		answers = null;
	});

	it("the held closure answers 2 after 1, 40, 100 and 200 reloads", () => {
		for (const count of RELOAD_COUNTS) expect(answers.held.get(count)).toBe("2");
	});

	it("the held closure answers 2 called inside context.run", () => {
		for (const count of RELOAD_COUNTS) expect(answers.insideRun.get(count)).toBe("2");
	});

	it("the first generation's timer closure keeps answering 2", () => {
		for (const count of RELOAD_COUNTS) expect(answers.timer.get(count)).toBe("2");
	});
});
