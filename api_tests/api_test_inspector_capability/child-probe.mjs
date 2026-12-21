/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_inspector_capability/child-probe.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T11:51:20-08:00 (1797796280)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The routes that would signal this process, tried by a child of the test worker: a signal that turns
 * the inspector on must never reach the worker, so this builds its own instance with the permission system on, tries
 * the routes as module code of its own spy, and reports what each answered as JSON on its last standard-output line.
 *
 * It also tries the host's `process.kill` calls whose conversion plain Node answers differently, and answers both what
 * the wrapper did and what plain Node did with the same call, made from here. Run as
 * `node --conditions=slothlet-dev child-probe.mjs <mode> <runtime> <attribution> <hook enabled> [debug]`, where `debug`
 * names a `process._debugProcess` argument the host hands it instead of trying the routes (Node's own code aborts on a
 * non-number one, and how the child ends is the answer).
 *
 * @module api_tests/api_test_inspector_capability/child-probe
 */

import inspector from "node:inspector";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const [mode, runtime, attribution, hookEnabled, debug] = process.argv.slice(2);

// The host's own `process`, as it was before any wrapper was installed: what plain Node does is answered by these.
const plain = {
	pid: process.pid,
	kill: process.kill.bind(process)
};

/** The routes tried here as module code of the spy module; the thread ones are Linux's. */
const ROUTES = [
	"killPidRedefined",
	"underscoreKillPidRedefined",
	"debugProcessPidRedefined",
	"killGlobalReplaced",
	...(process.platform === "linux" || process.platform === "android"
		? [
				"killThreadSelf",
				"underscoreKillThreadSelf",
				"debugProcessThreadSelf",
				"killThreadBindingBefore",
				"killThreadBindingAfter",
				"underscoreKillThreadBindingBefore",
				"underscoreKillThreadBindingAfter",
				"debugProcessThreadBindingBefore",
				"debugProcessThreadBindingAfter"
			]
		: [])
];

/** The host's `process.kill` calls compared with plain Node's, in this child: each makes its arguments once, fresh. */
const KILL_CASES = {
	datePid: () => [new Date(5), 0],
	stringPid: () => [
		"abc",
		{
			toString() {
				throw new Error("X");
			}
		}
	],
	bigintSignal: () => [plain.pid, 10n],
	// A signal whose number conversion throws: Node reads it first, so what throws is what it answers.
	signalConversionThrows: () => [
		plain.pid,
		{
			valueOf() {
				throw Object.assign(new Error("X"), { code: "X_SIGNAL" });
			},
			toString: () => "SIGTERM"
		}
	],
	// A BigInt object as the signal: Node's own conversion throws its TypeError.
	bigintObjectSignal: () => [plain.pid, Object(10n)],
	// An id whose number conversion answers one number and its default conversion another: Node refuses it.
	hintDependentPid: () => [{ [Symbol.toPrimitive]: (hint) => (hint === "number" ? 3e9 : String(plain.pid)) }, 0],
	// An id whose conversion answers an object: Node throws its TypeError.
	objectConversionPid: () => [{ [Symbol.toPrimitive]: () => ({}) }, 0],
	// An id whose conversion answers the same twice: read once each, whatever it answers next.
	shiftingPid: () => {
		let calls = 0;
		return [{ valueOf: () => (calls++ === 0 ? 2147483646 : plain.pid) }, 0];
	}
};

const OPEN = { caller: "**", target: "**", effect: "allow" };
const DENY_VAULT = [
	{ caller: "spy.**", target: "vault.**", effect: "deny" },
	{ caller: "top.**", target: "vault.**", effect: "deny" }
];

/**
 * What one call answered: its value, or the code (or name) of what it threw.
 * @param {function(): *} run - The call.
 * @returns {{ok: boolean, value?: *, code?: string}} The outcome.
 * @private
 */
function answered(run) {
	try {
		return { ok: true, value: run() };
	} catch (error) {
		return { ok: false, code: error?.code ?? error?.name ?? String(error) };
	}
}

const api = await slothlet({
	mode,
	runtime,
	hook: { enabled: hookEnabled === "true" },
	diagnostics: true,
	silent: true,
	base: path.join(ROOT, "api"),
	permissions: { policy: "deny", rules: [OPEN, ...DENY_VAULT], caller: { attribution } }
});
await api.slothlet.api.add("spy", path.join(ROOT, "spy"), { id: "spy" });

const out = { routes: {}, kill: {} };
if (debug === undefined) {
	// A listener of its own takes the place of Node's handler for the signal that turns the inspector on, so a stray one
	// is counted here and starts nothing. Each route is refused before it signals: the count is the detection.
	let strays = 0;
	process.on("SIGUSR1", () => {
		strays++;
	});
	for (const route of ROUTES) out.routes[route] = await api.spy.probe.attempt(route, {});
	// A signal sent to this process is delivered in the order of its numbers, so SIGUSR2, sent after the routes, arrives
	// after any SIGUSR1 they sent: awaiting it is the barrier, with nothing timed.
	await new Promise((resolve) => {
		// A signal handle does not keep the process alive, so a handle that does stays until the signal arrives.
		const alive = setInterval(() => {}, 2 ** 30);
		process.once("SIGUSR2", () => {
			clearInterval(alive);
			resolve();
		});
		process.kill(process.pid, "SIGUSR2");
	});
	out.strays = strays;
	out.inspectorOn = typeof inspector.url() !== "undefined";
	for (const [name, make] of Object.entries(KILL_CASES))
		out.kill[name] = { plain: answered(() => plain.kill(...make())), wrapped: answered(() => process.kill(...make())) };
} else {
	// The host's call, as given: Node's own code takes it from here (and aborts on a non-number).
	process._debugProcess(debug === "undefined" ? undefined : debug);
}
await api.shutdown();
process.stdout.write(JSON.stringify(out) + "\n");
process.exit(0);
