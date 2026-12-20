/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/live-resumed-call-run-callback.test.vitest.mjs
 *	@Date: 2026-12-19T11:51:54-08:00 (1797709914)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T09:36:35-08:00 (1797788195)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1639 — a run a resumed call's plain same-file call opens is seeded with the resumed call, not with
 * the export whose code the frames place; and a resumed job several waiting calls answer as is held to every one of
 * them, not to the first alone.
 *
 * @description
 * A leaf of `r.mjs` (`slow`) is still pending when a second leaf of the same file (`relay`) picks up after its own
 * `await` and makes a plain same-file call to a third export (`third`), which opens the run whose callback (code of
 * `r.mjs` too) calls `self.a.l5()` and `self.b.other()`. On the async runtime the run is seeded with the opening
 * flow's call, `r.relay`, whose code opened it. On the live runtime the opening code is held to a tie over the file's
 * waiting calls (#756), and the run was seeded with the leaf the frames place for the opening code — `r.third`, the
 * export whose code opens the run, not the waiting call that resumed (#1639). A deny on `r.third` then refused the
 * callback's calls on the live runtime where the async runtime allowed them, and a deny on `r.relay` missed them: the
 * disagreement fails closed one way and permissive the other. The run is now seeded with the waiting call the frames
 * place — the resumed job's own leaf frame, `r.relay` — with its own ceiling (the call's record's, held to the flow's
 * starter) and the callers the frames place further out; where zero or several of the waiting calls are placed, or
 * the frames tell nothing of the running instance's, the tie answers as it did.
 *
 * Several waiting calls can answer as the placed leaf: `handoff` hands its own async job to `q.hand` (a leaf that
 * runs the function it is handed), and the job resumes inside that handed call and opens the run. The tie then holds
 * two calls that answer as the resumed leaf — the plain job (no ceiling) and the handed call (the supplier
 * `r.handoff` runs it, so its ceiling is `q.hand`) — and the seed took the first of them alone: a deny on `q.hand`
 * missed the callback's calls, and the live runtime gave 42 where the async runtime refused. The seed is now held to
 * every waiting call the placed leaf answers as — their ceilings and the calls that handed code down to them combine
 * — with no one record standing for them all; where exactly one answers, the seed is that call's, record included.
 *
 * The rows run in eager and lazy, on both runtimes, with the run opened through `context.run` (full isolation), a
 * `partial` scope and a `full` scope; the async rows are the controls, and the deny rows are red-first on the live
 * runtime.
 *
 * @module tests/vitests/suites/permissions/live-resumed-call-run-callback
 */
import { describe, expect, it, afterEach } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.resolve(HERE, "../../../../api_tests/api_test_1639_resumed_call_run_callback");
const D = "PERMISSION_DENIED";
const ALLOW = { caller: "**", target: "**", effect: "allow" };

const MODES = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) MODES.push({ name: `${mode}/${runtime}`, mode, runtime });
const PLACES = ["run", "partial", "full"];

let api = null;
afterEach(async () => {
	await api?.shutdown();
	api = null;
});

const open = async ({ mode, runtime }, rules = []) => {
	api = await slothlet({ base: DIR, silent: true, mode, runtime, permissions: { policy: "allow", rules: [ALLOW, ...rules] } });
	// The targets are loaded by the host first: the call that loads a lazy target answers for its own caller (#1628),
	// so the load's attribution is kept out of the rows.
	await api.a.l5();
	await api.b.other();
	await api.q.hand(() => 0);
	return api;
};

const CASES = [
	{ leaf: "relay", rule: "none", rules: [], other: 42 },
	{ leaf: "relay", rule: "deny r.third > b.other", rules: [{ caller: "r.third", target: "b.other", effect: "deny" }], other: 42 },
	{ leaf: "relay", rule: "deny r.relay > b.other", rules: [{ caller: "r.relay", target: "b.other", effect: "deny" }], other: D },
	{ leaf: "relay", rule: "deny r.slow > b.other", rules: [{ caller: "r.slow", target: "b.other", effect: "deny" }], other: 42 },
	{ leaf: "handoff", rule: "none", rules: [], other: 42 },
	{ leaf: "handoff", rule: "deny q.hand > b.other", rules: [{ caller: "q.hand", target: "b.other", effect: "deny" }], other: D }
];

describe.each(MODES)("Permissions > a run a resumed call's plain same-file call opens > $name", (m) => {
	describe.each(PLACES)("%s", (place) => {
		it.each(CASES)("$leaf, $rule: the callback's calls answer as the call that resumed", async ({ leaf, rules, other }) => {
			await open(m, rules);
			// `slow` is started first and not awaited: it is still pending while the run's callback makes its calls.
			const pending = api.r.slow();
			const answer = await api.r[leaf](place);
			expect(await pending).toBe(1);
			expect(answer).toEqual([42, other]);
		});
	});
});
