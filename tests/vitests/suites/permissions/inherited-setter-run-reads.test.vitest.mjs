/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/inherited-setter-run-reads.test.vitest.mjs
 *	@Date: 2026-12-14T05:56:21-08:00 (1797256581)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T06:30:08-08:00 (1797258608)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An inherited accessor a run's view writes, and reads back, answers as plain JavaScript does — in a run
 * the host opens, one the module opens itself, and a run opened inside another (#1445).
 *
 * @description
 * The instance holds its accessors on the class prototype, so a write to one is a write the view inherits. The write
 * runs the setter with the view as `this`, and the read of the member afterwards runs the getter with the view as
 * `this` too, so both see what the run wrote. What the run holds of the node decides the lookup as the instance's own
 * members do: a member the run defined as data stays data (the class setter never runs, and the instance's own member
 * keeps the value it booted with), and deleting the instance's own data member in the run puts the inherited accessor
 * back, so the write runs it and the read answers from the chain. A prototype the run gave the node, and a trap-less
 * Proxy on the instance's chain, forward the write to their setter with the view kept as the receiver. Every answer is
 * the plain object's, outside any run as the plain twin, and the same in a run the host opens, one the module opens
 * itself, and a nested run (a run.self inside a full scope). With the permission system on and a call deny on the
 * holder, the write is refused as an own accessor's is, in the nested run as in the others, and a getter-only member is
 * refused with the TypeError plain JavaScript throws. Every flow boots its own api, so no flow sees what another wrote,
 * deleted or put on a chain, and the reads the rows take after a flow's runs have closed answer what the instance
 * booted with: a run's write stays in the run (the none flow's writes are the module's own run's, which stays open, and
 * read back through it).
 * @module tests/vitests/suites/permissions/inherited-setter-run-reads
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_inherited_setter_run_reads");
const DENIED = "PERMISSION_DENIED";

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/**
 * The flows a write runs in: outside any run, in a full run the host opens, in a run the module opens itself, and in a
 * nested run (that run inside a full run). Each hands the steps a writer bound to the flow.
 * @param {object} api - The api.
 * @param {object} who - The module whose writer runs.
 * @param {function(function(...*): Promise<string>): Promise<*>} fn - The steps, handed one writer.
 * @returns {Promise<*>} What the steps answered.
 */
const FLOWS = {
	none: (api, who, fn) => fn((...args) => who.leaf(api).act(...args)),
	"a full run the host opens": (api, who, fn) =>
		api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => fn((...args) => who.leaf(api).act(...args)) }),
	"a run the module opens itself": (api, who, fn) => who.leaf(api).inRunFlow(fn),
	"a nested run": (api, who, fn) => api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => who.leaf(api).inRunFlow(fn) })
};

const FLOW_NAMES = ["none", "a full run the host opens", "a run the module opens itself", "a nested run"];

describe.each(matrix)("an inherited accessor in a run answers as plain JavaScript > $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = undefined;
	});

	/**
	 * Boot the fixture with the module loaded, under `rules` when the permission system is on.
	 * @param {Array<object>} [rules] - The rules, when the system is on.
	 * @returns {Promise<object>} The api.
	 */
	const boot = async (rules) => {
		api = await slothlet({
			base: `${FIXTURE}/mod`,
			mode,
			runtime,
			silent: true,
			...(rules ? { permissions: { mode: "on", policy: "allow", rules } } : {})
		});
		await api.inst;
		await api.shadow;
		await api.prox;
		await api.chain;
		await api.act.act;
		return api;
	};

	/** The writer of the flows. */
	const who = { leaf: (api) => api.act };

	/**
	 * Boot a fresh api, run the steps in one flow, and shut the api down: every flow sees the instance as it loaded.
	 * @param {string} flow - The flow's key.
	 * @param {function(function(...*): Promise<string>): Promise<*>} fn - The steps.
	 * @param {Array<object>} [rules] - The rules, when the permission system is on.
	 * @returns {Promise<Array<object>>} The answers.
	 */
	const runFlow = async (flow, fn, rules, after) => {
		await boot(rules);
		try {
			const out = await FLOWS[flow](api, who, fn);
			const lines = (Array.isArray(out) ? out : [out]).map((line) => JSON.parse(line));
			// The flow's runs are closed here, and the read runs outside any of them: what a run's writes stayed in, the
			// instance holds as it booted (#1445).
			if (after !== undefined) lines.push(JSON.parse(await who.leaf(api).act(after[0], after[1], "read", after[2])));
			return lines;
		} finally {
			await api.slothlet.shutdown();
			api = undefined;
		}
	};

	it("the read after a setter write in a run goes through the getter, on the view", async () => {
		for (const flow of FLOW_NAMES) {
			const [assigned, read, held] = await runFlow(
				flow,
				async (write) => [await write(["inst"], "sx", "assign"), await write(["inst"], "sx", "read", "sx")],
				undefined,
				[["inst"], "sx", "store"]
			);
			expect(assigned.code).toBe("ok");
			expect(read.after).toBe(5);
			// Outside any run, the none flow's write is the module's own run's, which stays open and answers what it
			// wrote; a run the host or the module opened for the flow is closed here, its write stayed in it, and the
			// instance holds what it booted with (#1445).
			expect(held.after).toBe(flow === "none" ? 5 : 1);
		}
	});

	it("a member the run defined as data stays data", async () => {
		for (const flow of FLOW_NAMES) {
			const [defined, assigned, read, held] = await runFlow(flow, async (write) => [
				await write(["inst"], "sx", "defineData"),
				await write(["inst"], "sx", "assign"),
				await write(["inst"], "sx", "read", "sx"),
				await write(["inst"], "sx", "read", "store")
			]);
			expect(defined.code).toBe("ok");
			expect(assigned.code).toBe("ok");
			expect(read.after).toBe(5);
			// The write is the run's own data: the class setter never ran, so the instance's store is what it booted with.
			expect(held.after).toBe(1);
		}
	});

	it("deleting the instance's own data member in a run puts the inherited setter back", async () => {
		for (const flow of FLOW_NAMES) {
			const [deleted, assigned, read, store, held] = await runFlow(
				flow,
				async (write) => [
					await write(["shadow"], "sx", "delete"),
					await write(["shadow"], "sx", "assign"),
					await write(["shadow"], "sx", "read", "sx"),
					await write(["shadow"], "sx", "read", "store")
				],
				undefined,
				[["shadow"], "sx", "store"]
			);
			expect(deleted.code).toBe("ok");
			expect(assigned.code).toBe("ok");
			expect(read.after).toBe(5);
			expect(store.after).toBe(5);
			// Outside any run, the none flow's write is the module's own run's, which stays open and answers what it
			// wrote; a run the host or the module opened for the flow is closed here, its write stayed in it, and the
			// instance holds what it booted with (#1445).
			expect(held.after).toBe(flow === "none" ? 5 : 1);
		}
	});

	it("a trap-less Proxy on the instance's chain forwards the write to its setter", async () => {
		for (const flow of FLOW_NAMES) {
			const [prepared, assigned, read, store] = await runFlow(flow, async (write) => [
				await write(["prox"], "px", "proxy"),
				await write(["prox"], "px", "assign"),
				await write(["prox"], "px", "read", "px"),
				await write(["prox"], "px", "read", "pstore")
			]);
			expect(prepared.code).toBe("ok");
			expect(assigned.code).toBe("ok");
			expect(read.after).toBe(5);
			expect(store.after).toBe(5);
		}
	});

	it("a prototype the run gave the node forwards the write to its setter", async () => {
		for (const flow of FLOW_NAMES) {
			const [prepared, assigned, read, held] = await runFlow(flow, async (write) => [
				await write(["inst"], "sx", "given"),
				await write(["inst"], "sx", "assign"),
				await write(["inst"], "sx", "read", "sx"),
				await write(["inst"], "sx", "read", "viaGiven")
			]);
			expect(prepared.code).toBe("ok");
			expect(assigned.code).toBe("ok");
			expect(read.after).toBe(5);
			expect(held.after).toBe(5);
		}
	});

	it("a call deny on the holder refuses an inherited setter's write as an own accessor's is", async () => {
		for (const flow of FLOW_NAMES.slice(1)) {
			const [assigned] = await runFlow(flow, async (write) => [await write(["inst"], "sx", "assign")], [
				{ caller: "act.**", target: "inst:call", effect: "deny" }
			]);
			expect(assigned.code).toBe(DENIED);
		}
	});

	it("a call deny on the holder refuses a trap-less Proxy's forwarded write too", async () => {
		for (const flow of FLOW_NAMES.slice(1)) {
			const [prepared, assigned] = await runFlow(
				flow,
				async (write) => [await write(["prox"], "px", "proxy"), await write(["prox"], "px", "assign")],
				[{ caller: "act.**", target: "prox:call", effect: "deny" }]
			);
			expect(prepared.code).toBe("ok");
			expect(assigned.code).toBe(DENIED);
		}
	});

	it("a getter-only member refuses the write with the TypeError plain JavaScript throws", async () => {
		for (const flow of FLOW_NAMES) {
			const [assigned] = await runFlow(flow, async (write) => [await write(["inst"], "only", "assign")]);
			// The TypeError reaches the reader as the view's proxy words it, or as the plain object's.
			expect(assigned.code).toMatch(/only a getter|trap returned falsish for property/);
		}
	});
});
