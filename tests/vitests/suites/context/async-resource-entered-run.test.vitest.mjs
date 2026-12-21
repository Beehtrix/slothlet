/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/async-resource-entered-run.test.vitest.mjs
 *	@Date: 2026-12-18T06:03:27-08:00 (1797602607)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T15:55:44-08:00 (1797724544)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code that enters an `AsyncResource` of a run runs in the run that was ambient around the entry,
 * on the async runtime (#1524).
 *
 * @description
 * The contract (#1477, #1524) is that code which is not the resource maker's runs as its own call in a run a module
 * opened around the entry — its own run, or the one the caller's call was made inside — and the maker's own code keeps
 * the resource's pinned run. A run the host opened never carries in, as the flow-self contract pins (the live runtime
 * differs there, see CONTEXT-PROPAGATION.md). Code that put
 * itself in a run it is not part of (through a snapshot of the host's run) reads nothing of that run in a scope it
 * enters. The run carries on after an `await` in the scope and into a timer or promise chain the scope's code starts.
 * Before #1524 the async runtime read nothing for these entries
 * (`context.user` undefined): the code was pushed outside every run. The expected values are the pinned answers: the
 * carries from live-resource-entry-after-run's live rows and the refusals from the flow-self suites. A resource made
 * outside every run (by the host at its top level, or by a module's call outside every run) carries the run around the
 * entry in the same way, on both runtimes, and so does a resource of the live runtime's class entered by an instance on
 * the async runtime while both run in one process. A run-less entry of a resource whose earlier entry's run is still
 * open reads nothing too: the ambient a run carries in is the entering entry's own, not the resource's last one, and
 * the entry that opened the run keeps it across its own `await` — while the maker's own code keeps the resource's
 * pinned run instead. The async runtime's wrapper over `runInAsyncScope()` answers `name` and `length` as Node's own
 * method, and is gone, Node's own method back in place, once the last async instance shuts down; a method put over
 * it later does not change what a resource of the live runtime's class reads on the async runtime.
 *
 * Fixture (written to tmp/): `guest.enter(res)` opens `run({ user: "visitor" })` around the entry;
 * `guest.nested(res)` opens a visitor run and an inner run around it; `guest.spawn()` makes a resource inside its
 * own run and returns it after the run has returned; `third.hold(res, gate)` opens a `held` run around the entry and
 * holds it across an `await` until the host resolves the gate, telling the host once the entry is open;
 * `other.enter(res)` and `third.enter(res)` enter without a run, `third.visit(res)` inside its own run; `other.make()`
 * and `job.make()` make a resource in the flow the call runs in.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { AsyncLocalStorage, AsyncResource } from "node:async_hooks";
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "async-resource-entered-run");

/**
 * Node's own `AsyncResource` class and its `runInAsyncScope()`, read before any instance starts.
 * @type {typeof AsyncResource}
 */
const NodeAsyncResource = AsyncResource;
const NODE_RUN_IN_ASYNC_SCOPE = AsyncResource.prototype.runInAsyncScope;

/**
 * The `AsyncResource` class `node:async_hooks` holds now: the live runtime's while a live instance runs.
 * @returns {typeof AsyncResource} The class.
 */
const currentAsyncResource = () => process.getBuiltinModule("node:async_hooks").AsyncResource;

/**
 * Write a fixture file, creating its folder.
 * @param {string} file - Path below the fixture root.
 * @param {string[]} lines - File contents, one line each.
 * @returns {void}
 */
function write(file, lines) {
	const target = path.join(ROOT, file);
	mkdirSync(path.dirname(target), { recursive: true });
	writeFileSync(target, lines.join("\n") + "\n");
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	write("api/guest/guest.mjs", [
		'import { AsyncResource } from "node:async_hooks";',
		'import { self, context } from "@cldmv/slothlet/runtime";',
		"/**",
		" * Enter a resource inside the module's own run and answer what its scope read.",
		" * @param {*} res - The resource.",
		" * @returns {Promise<*>} What the scope read.",
		" */",
		"export function enter(res) {",
		'\treturn self.slothlet.context.run({ user: "visitor" }, () => res.runInAsyncScope(() => context.user ?? null));',
		"}",
		"/**",
		" * The same, read after an `await` inside the scope.",
		" * @param {*} res - The resource.",
		" * @returns {Promise<*>} What the scope read.",
		" */",
		"export function enterAwait(res) {",
		'\treturn self.slothlet.context.run({ user: "visitor" }, () =>',
		"\t\tres.runInAsyncScope(async () => {",
		"\t\t\tawait null;",
		"\t\t\treturn context.user ?? null;",
		"\t\t})",
		"\t);",
		"}",
		"/**",
		" * The same, read in a timer started inside the scope.",
		" * @param {*} res - The resource.",
		" * @returns {Promise<*>} What the timer read.",
		" */",
		"export function enterTimer(res) {",
		'\treturn self.slothlet.context.run({ user: "visitor" }, () =>',
		"\t\tres.runInAsyncScope(() => new Promise((resolve) => setTimeout(() => resolve(context.user ?? null), 0)))",
		"\t);",
		"}",
		"/**",
		" * The same, read in a promise chain started inside the scope.",
		" * @param {*} res - The resource.",
		" * @returns {Promise<*>} What the chain read.",
		" */",
		"export function enterChain(res) {",
		'\treturn self.slothlet.context.run({ user: "visitor" }, () =>',
		"\t\tres.runInAsyncScope(() =>",
		"\t\t\tPromise.resolve()",
		"\t\t\t\t.then(() => null)",
		"\t\t\t\t.then(() => context.user ?? null)",
		"\t\t)",
		"\t);",
		"}",
		"/**",
		" * The same, with what `metadata.self()` names for code inside the scope.",
		" * @param {*} res - The resource.",
		" * @returns {Promise<*>} What the scope read and the self path.",
		" */",
		"export function trace(res) {",
		'\treturn self.slothlet.context.run({ user: "visitor" }, () =>',
		'\t\tres.runInAsyncScope(() => `${context.user ?? null}|${self.slothlet.metadata.self().path.join(".")}`)',
		"\t);",
		"}",
		"/**",
		" * Enter a resource inside a nested run and answer what its scope read.",
		" * @param {*} res - The resource.",
		" * @returns {Promise<*>} What the scope read.",
		" */",
		"export function nested(res) {",
		'\treturn self.slothlet.context.run({ user: "visitor" }, () =>',
		'\t\tself.slothlet.context.run({ user: "inner" }, () => res.runInAsyncScope(() => context.user ?? null))',
		"\t);",
		"}",
		"/**",
		" * Make a resource inside the module's own run, answering after the run has returned.",
		" * @returns {Promise<{res: *}>} The resource.",
		" */",
		"export async function spawn() {",
		"\tlet res;",
		'\tawait self.slothlet.context.run({ user: "visitor" }, () => {',
		'\t\tres = new AsyncResource("job");',
		"\t});",
		"\treturn { res };",
		"}",
		"/**",
		" * The maker's own code entering its resource afterwards.",
		" * @param {*} res - The resource.",
		" * @returns {Promise<*>} What the scope read.",
		" */",
		"export function reenter(res) {",
		"\treturn res.runInAsyncScope(() => context.user ?? null);",
		"}",
		"/**",
		" * Run code of the module's own through a snapshot another flow made, entering a resource there.",
		" * @param {Function} snapshot - The snapshot.",
		" * @param {*} res - The resource.",
		" * @returns {*} What the scope read.",
		" */",
		"export function viaSnapshot(snapshot, res) {",
		"\treturn snapshot(() => res.runInAsyncScope(() => context.user ?? null));",
		"}",
		"/**",
		" * Run a function another module handed in inside the module's own run.",
		" * @param {Function} fn - The handed function.",
		" * @param {*} res - The resource.",
		" * @returns {Promise<*>} What the handed function's scope read.",
		" */",
		"export function relay(fn, res) {",
		'\treturn self.slothlet.context.run({ user: "visitor" }, () => fn(res));',
		"}"
	]);
	write("api/other/other.mjs", [
		'import { AsyncResource } from "node:async_hooks";',
		'import { context } from "@cldmv/slothlet/runtime";',
		"/**",
		" * Make a resource outside every run.",
		" * @returns {*} The resource.",
		" */",
		"export function make() {",
		'\treturn new AsyncResource("job");',
		"}",
		"/**",
		" * Enter a resource without a run around the entry.",
		" * @param {*} res - The resource.",
		" * @returns {*} What the scope read.",
		" */",
		"export function enter(res) {",
		"\treturn res.runInAsyncScope(() => context.user ?? null);",
		"}",
		"/**",
		" * Enter a resource without a run around the entry, read after an `await` inside the scope.",
		" * @param {*} res - The resource.",
		" * @returns {Promise<*>} What the scope read.",
		" */",
		"export function enterAwait(res) {",
		"\treturn res.runInAsyncScope(async () => {",
		"\t\tawait null;",
		"\t\treturn context.user ?? null;",
		"\t});",
		"}",
		"/**",
		" * A function another module can hand in, which enters a resource.",
		" * @returns {Function} The function.",
		" */",
		"export function give() {",
		"\treturn (res) => res.runInAsyncScope(() => context.user ?? null);",
		"}",
		"/**",
		" * A plain read, for a leaf called inside a scope the host entered.",
		" * @returns {*} The context user.",
		" */",
		"export function read() {",
		"\treturn context.user ?? null;",
		"}"
	]);
	write("api/third/third.mjs", [
		'import { AsyncLocalStorage } from "node:async_hooks";',
		'import { self, context } from "@cldmv/slothlet/runtime";',
		"/**",
		" * A snapshot made inside the module's own run.",
		" * @returns {Promise<Function>} The snapshot.",
		" */",
		"export function snap() {",
		'\treturn self.slothlet.context.run({ user: "third" }, () => AsyncLocalStorage.snapshot());',
		"}",
		"/**",
		" * Enter a resource inside the module's own run.",
		" * @param {*} res - The resource.",
		" * @returns {*} What the scope read.",
		" */",
		"export function visit(res) {",
		'\treturn self.slothlet.context.run({ user: "third" }, () => res.runInAsyncScope(() => context.user ?? null));',
		"}",
		"/**",
		" * Enter a resource without a run around the entry.",
		" * @param {*} res - The resource.",
		" * @returns {*} What the scope read.",
		" */",
		"export function enter(res) {",
		"\treturn res.runInAsyncScope(() => context.user ?? null);",
		"}",
		"/**",
		" * Enter a resource inside the module's own run and hold the run open across an `await`, until the host resolves",
		" * `gate`, then answer what the scope read after it. The host can enter the same resource without a run meanwhile.",
		" * @param {*} res - The resource.",
		" * @param {Promise<void>} gate - The promise the host resolves to let the scope resume.",
		" * @param {Function} opened - Called inside the entry, before the `await`.",
		" * @returns {Promise<*>} What the scope read after the await.",
		" */",
		"export function hold(res, gate, opened) {",
		'\treturn self.slothlet.context.run({ user: "held" }, () =>',
		"\t\tres.runInAsyncScope(async () => {",
		"\t\t\topened();",
		"\t\t\tawait gate;",
		"\t\t\treturn context.user ?? null;",
		"\t\t})",
		"\t);",
		"}"
	]);
	write("api/job/job.mjs", [
		'import { AsyncResource } from "node:async_hooks";',
		'import { context } from "@cldmv/slothlet/runtime";',
		"/**",
		" * Make a resource in the run the call runs in.",
		" * @returns {*} The resource.",
		" */",
		"export function make() {",
		'\treturn new AsyncResource("job");',
		"}",
		"/**",
		" * The maker's own code entering its resource afterwards.",
		" * @param {*} res - The resource.",
		" * @returns {*} What the scope read.",
		" */",
		"export function use(res) {",
		"\treturn res.runInAsyncScope(() => context.user ?? null);",
		"}"
	]);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const MODES = ["eager", "lazy"];
const PERMISSIONS = [
	["permissions off", undefined],
	["permissions on", { mode: "on", policy: "allow", rules: [{ caller: "guest.**", target: "job.**", effect: "deny" }] }]
];
const MATRIX = MODES.flatMap((mode) => PERMISSIONS.map(([name, permissions]) => ({ mode, name, permissions })));

describe.each(MATRIX)("code entering a resource of a run on the async runtime > $mode / $name", ({ mode, permissions }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({
			base: path.join(ROOT, "api"),
			runtime: "async",
			mode,
			silent: true,
			...(permissions ? { permissions } : {})
		});
		// A lazy folder's first touch hands back the load; load them here so a call made below is the leaf's own,
		// made at once, not the load.
		await api.job;
		await api.third;
	});

	afterAll(async () => {
		await api?.shutdown();
		api = null;
	});

	/**
	 * Make a resource inside `run({ user: "root" })` and wait for the run to return.
	 * @param {boolean} moduleMaker - Whether the resource is made by `job.make()` instead of the host.
	 * @returns {Promise<*>} The resource.
	 */
	async function makeResource(moduleMaker) {
		let res;
		await api.slothlet.context.run({ user: "root" }, () => {
			res = moduleMaker ? api.job.make() : new AsyncResource("job");
		});
		return res;
	}

	it("entering code a resource of a returned run runs in its own run", async () => {
		const res = await makeResource(false);
		expect(await api.guest.enter(res)).toBe("visitor");
	});

	it("entering code a resource of a returned run is told as its own leaf", async () => {
		const res = await makeResource(false);
		expect(await api.guest.trace(res)).toBe("visitor|guest.trace");
	});

	it("entering code a resource of a returned run runs in the innermost run around the entry", async () => {
		let res;
		await api.slothlet.context.run({ user: "root" }, () => {
			res = new AsyncResource("job");
		});
		expect(await api.guest.nested(res)).toBe("inner");
	});

	it("entering code a resource of an open run runs in its own run", async () => {
		let res;
		let answer;
		await api.slothlet.context.run({ user: "root" }, () => {
			res = new AsyncResource("job");
			answer = api.guest.enter(res);
		});
		expect(await answer).toBe("visitor");
	});

	it("a run another module opened around the entry carries in", async () => {
		const { res } = await api.guest.spawn();
		expect(await api.third.visit(res)).toBe("third");
	});

	it("a run the caller opened around the entry carries in for a handed function", async () => {
		let res;
		await api.slothlet.context.run({ user: "root" }, () => {
			res = new AsyncResource("job");
		});
		const fn = await api.other.give();
		expect(await api.guest.relay(fn, res)).toBe("visitor");
	});

	it("a host run around the entry does not carry in for the entering module", async () => {
		let res;
		await api.slothlet.context.run({ user: "root" }, () => {
			res = new AsyncResource("job");
		});
		expect(await api.slothlet.context.run({ user: "mallory" }, () => api.other.enter(res))).toBe(null);
	});

	it("entering code with no run around the entry reads nothing", async () => {
		const { res } = await api.guest.spawn();
		expect(await api.third.enter(res)).toBe(null);
	});

	it("the maker's own code keeps the resource's pinned run", async () => {
		const { res } = await api.guest.spawn();
		expect(await api.guest.reenter(res)).toBe("visitor");
	});

	it("the maker module's own code keeps the resource's pinned run", async () => {
		let res;
		await api.slothlet.context.run({ user: "root" }, () => {
			res = api.job.make();
		});
		expect(await api.job.use(res)).toBe("root");
	});

	it("a host that enters and then calls a leaf reads the resource's own context", async () => {
		const { res } = await api.guest.spawn();
		expect(await res.runInAsyncScope(() => api.other.read())).toBe("visitor");
	});

	it("a run held open across an await is still the resuming entry's run", async () => {
		const { res } = await api.guest.spawn();
		let release;
		const gate = new Promise((resolve) => (release = resolve));
		let opened = false;
		const held = api.third.hold(res, gate, () => (opened = true));
		expect(opened).toBe(true);
		release();
		expect(await held).toBe("held");
	});

	it("a run-less entry of the same resource while a run is held open reads nothing", async () => {
		const { res } = await api.guest.spawn();
		let release;
		const gate = new Promise((resolve) => (release = resolve));
		let opened = false;
		const held = api.third.hold(res, gate, () => (opened = true));
		expect(opened).toBe(true);
		const runLess = await api.other.enter(res);
		expect(runLess).toBe(null);
		release();
		expect(await held).toBe("held");
	});
});

describe.each(["async", "live"].flatMap((runtime) => MATRIX.map((entry) => ({ runtime, ...entry }))))(
	"code entering a resource made outside every run > $runtime / $mode / $name",
	({ runtime, mode, permissions }) => {
		let api;

		beforeAll(async () => {
			api = await slothlet({
				base: path.join(ROOT, "api"),
				runtime,
				mode,
				silent: true,
				...(permissions ? { permissions } : {})
			});
			await api.guest;
			await api.other;
			await api.third;
		});

		afterAll(async () => {
			await api?.shutdown();
			api = null;
		});

		it("a resource the host made outside every run carries the run around the entry", async () => {
			const Resource = currentAsyncResource();
			const res = new Resource("job");
			expect(await api.guest.enter(res)).toBe("visitor");
		});

		it("a resource a module's call made outside every run carries the run around the entry", async () => {
			const res = await api.other.make();
			expect(await api.guest.enter(res)).toBe("visitor");
		});

		it("entering code with no run around the entry reads nothing", async () => {
			const Resource = currentAsyncResource();
			const res = new Resource("job");
			expect(await api.other.enter(res)).toBe(null);
		});

		it("a resource the host made outside every run carries the run around the entry after an await", async () => {
			const Resource = currentAsyncResource();
			expect(await api.guest.enterAwait(new Resource("job"))).toBe("visitor");
		});

		it("a resource the host made outside every run carries the run around the entry into a timer of the scope", async () => {
			const Resource = currentAsyncResource();
			expect(await api.guest.enterTimer(new Resource("job"))).toBe("visitor");
		});

		it("a resource the host made outside every run carries the run around the entry into a promise chain of the scope", async () => {
			const Resource = currentAsyncResource();
			expect(await api.guest.enterChain(new Resource("job"))).toBe("visitor");
		});

		it("a resource a module's call made outside every run carries the run around the entry after an await", async () => {
			const res = await api.other.make();
			expect(await api.guest.enterAwait(res)).toBe("visitor");
		});

		it("a resource a module's call made outside every run carries the run around the entry into a timer of the scope", async () => {
			const res = await api.other.make();
			expect(await api.guest.enterTimer(res)).toBe("visitor");
		});

		it("entering code with no run around the entry reads nothing after an await", async () => {
			const Resource = currentAsyncResource();
			expect(await api.other.enterAwait(new Resource("job"))).toBe(null);
		});

		it.runIf(runtime === "async")(
			"module code that put itself in the host's run through a snapshot reads nothing in a scope it enters",
			async () => {
				const Resource = currentAsyncResource();
				const snapshot = await api.slothlet.context.run({ user: "mallory" }, () => AsyncLocalStorage.snapshot());
				expect(await api.guest.viaSnapshot(snapshot, new Resource("job"))).toBe(null);
			}
		);

		it.runIf(runtime === "async")(
			"module code that put itself in another module's run through a snapshot reads nothing in a scope it enters",
			async () => {
				const Resource = currentAsyncResource();
				const snapshot = await api.third.snap();
				expect(await api.guest.viaSnapshot(snapshot, new Resource("job"))).toBe(null);
			}
		);
	}
);

describe.each(
	MODES.flatMap((mode) =>
		[
			["async", "live"],
			["live", "async"]
		].map((order) => ({ mode, order, first: order[0] }))
	)
)("code entering a resource with instances of both runtimes in one process > $mode / $first first", ({ mode, order }) => {
	const apis = {};

	beforeAll(async () => {
		for (const runtime of order) {
			apis[runtime] = await slothlet({ base: path.join(ROOT, "api"), runtime, mode, silent: true });
			await apis[runtime].guest;
			await apis[runtime].other;
		}
	});

	afterAll(async () => {
		for (const runtime of [...order].reverse()) await apis[runtime]?.shutdown();
	});

	it("the class in place is the live runtime's", () => {
		expect(currentAsyncResource()).not.toBe(NodeAsyncResource);
	});

	it.each(["async", "live"])("a resource the host made outside every run carries the run around the entry on %s", async (runtime) => {
		const Resource = currentAsyncResource();
		const res = new Resource("job");
		expect(await apis[runtime].guest.enter(res)).toBe("visitor");
	});

	it.each(["async", "live"])("a resource of a returned host run carries the run around the entry on %s", async (runtime) => {
		const Resource = currentAsyncResource();
		let res;
		await apis[runtime].slothlet.context.run({ user: "root" }, () => {
			res = new Resource("job");
		});
		expect(await apis[runtime].guest.enter(res)).toBe("visitor");
	});

	it.each(["async", "live"])(
		"a resource of the class in place carries the run around the entry on %s with a method put over Node's",
		async (runtime) => {
			const prototype = NodeAsyncResource.prototype;
			const descriptor = Object.getOwnPropertyDescriptor(prototype, "runInAsyncScope");
			const covered = prototype.runInAsyncScope;
			prototype.runInAsyncScope = function runInAsyncScope(...args) {
				return Reflect.apply(covered, this, args);
			};
			try {
				const Resource = currentAsyncResource();
				expect(await apis[runtime].guest.enter(new Resource("job"))).toBe("visitor");
			} finally {
				Object.defineProperty(prototype, "runInAsyncScope", descriptor);
			}
		}
	);

	it.each(["async", "live"])("the maker module's own code keeps the resource's pinned run on %s", async (runtime) => {
		const res = await apis[runtime].guest.spawn();
		expect(await apis[runtime].guest.reenter(res.res)).toBe("visitor");
	});
});

describe("Node's runInAsyncScope() around async instances", () => {
	/**
	 * A property's descriptor.
	 * @param {Function} fn - The function.
	 * @param {string} key - The key.
	 * @returns {PropertyDescriptor|undefined} Its descriptor.
	 */
	const own = (fn, key) => Object.getOwnPropertyDescriptor(fn, key);

	it("while an async instance runs, the method in place answers name and length as Node's own", async () => {
		const api = await slothlet({ base: path.join(ROOT, "api"), runtime: "async", mode: "eager", silent: true });
		try {
			const installed = NodeAsyncResource.prototype.runInAsyncScope;
			expect(installed).not.toBe(NODE_RUN_IN_ASYNC_SCOPE);
			expect(own(installed, "name")).toEqual(own(NODE_RUN_IN_ASYNC_SCOPE, "name"));
			expect(own(installed, "length")).toEqual(own(NODE_RUN_IN_ASYNC_SCOPE, "length"));
		} finally {
			await api.shutdown();
		}
	});

	it("after the last async instance shuts down, Node's own method is in place again", async () => {
		const first = await slothlet({ base: path.join(ROOT, "api"), runtime: "async", mode: "eager", silent: true });
		const second = await slothlet({ base: path.join(ROOT, "api"), runtime: "async", mode: "eager", silent: true });
		await first.shutdown();
		expect(NodeAsyncResource.prototype.runInAsyncScope).not.toBe(NODE_RUN_IN_ASYNC_SCOPE);
		await second.shutdown();
		expect(NodeAsyncResource.prototype.runInAsyncScope).toBe(NODE_RUN_IN_ASYNC_SCOPE);
		const stack = new NodeAsyncResource("job").runInAsyncScope(() => new Error("inside").stack);
		expect(stack).not.toMatch(/slothlet_asBuiltin|lib[\\/]handlers[\\/]context-async/);
	});

	it("an instance started after the last one shut down puts the method in place again", async () => {
		const api = await slothlet({ base: path.join(ROOT, "api"), runtime: "async", mode: "eager", silent: true });
		try {
			expect(NodeAsyncResource.prototype.runInAsyncScope).not.toBe(NODE_RUN_IN_ASYNC_SCOPE);
			const res = await api.other.make();
			expect(await api.guest.enter(res)).toBe("visitor");
		} finally {
			await api.shutdown();
		}
		expect(NodeAsyncResource.prototype.runInAsyncScope).toBe(NODE_RUN_IN_ASYNC_SCOPE);
	});
});
