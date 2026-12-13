/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/module-inspect-hook.test.vitest.mjs
 *	@Date: 2026-12-13T12:20:00-08:00 (1797195600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T12:20:00-08:00 (1797195600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module's `util.inspect` of a node answers to the module's own rules (#1400) and prints a
 * built-in or a hook-held class without running what it may not (#1401).
 *
 * @description
 * `util.inspect(self.v.conn)` inside a module found the class's own inspect hook through the node and Node ran it —
 * with the node as the receiver, which a hook reading private state cannot survive (#1401), and with no call check
 * on the hook, so a caller denied the member got its text anyway (#1400). Expected: the hook is a method call like
 * any other, checked against the reader; a caller that may not call it is shown the class name and the members it
 * may read; a built-in prints as it does in plain JS. The host's own ask of the same values keeps #1395's answers.
 * @module tests/vitests/suites/unified-wrapper/module-inspect-hook
 */

import util from "node:util";
import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_module_inspect_hook");

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

const RULES = {
	mode: "on",
	policy: "allow",
	rules: [{ caller: "guest.**", target: "v.conn", effect: "deny" }]
};

let api;
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
	globalThis.__moduleInspectHookRan = undefined;
});

describe.each(matrix)("a module's util.inspect answers to its rules ($mode, $runtime)", ({ mode, runtime }) => {
	it("a caller denied the member is not shown the class's hook text, and the hook does not run (#1400)", async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: RULES });
		const shown = await api.guest.probe("conn");
		expect(globalThis.__moduleInspectHookRan).toBe(undefined);
		expect(shown).toContain("Conn");
		expect(shown).not.toContain("open since 9:00");
	});

	it("a URL prints as plain JS prints one (#1401)", async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: RULES });
		const shown = await api.guest.probe("site.url");
		expect(shown).toContain("URL");
		expect(shown).toContain("example.com");
	});

	it("a Headers object prints as plain JS prints one (#1401)", async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: RULES });
		const shown = await api.guest.probe("site.headers");
		expect(shown).toContain("Headers");
	});

	it("a class whose hook reads a private field prints its name and public members (#1401)", async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: RULES });
		const shown = await api.guest.probe("site.hidden");
		expect(shown).toContain("Hidden");
		expect(shown).toContain("label");
		expect(shown).not.toContain("hidden s");
	});

	it("the host's own ask of the same values keeps #1395's answers", async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: RULES });
		await api.v;
		expect(String(util.inspect(api.v.conn))).toContain("open since 9:00");
		expect(globalThis.__moduleInspectHookRan).toBe(true);
	});
});
