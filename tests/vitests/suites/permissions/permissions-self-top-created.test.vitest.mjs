/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-self-top-created.test.vitest.mjs
 *	@Date: 2026-12-16T02:33:56-08:00 (1797417236)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-16T03:04:54-08:00 (1797419094)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member a module creates at the top of `self` is its own (#1483).
 *
 * PERMISSIONS.md promises that a member module code creates at runtime — "assigned or defined on a node or at the
 * top of `self`" — is owned by the module that created it, so with the owner grant it reaches it under a
 * deny-by-default policy. That held for a member created on a node; one created at the top of `self` was recorded
 * for no one, so the grant never reached it: its reads, its writes and its delete were all refused with
 * `PERMISSION_DENIED`.
 *
 * The rows here are the issue's: an accessor defined at the top of `self` is read, written (its setter runs) and
 * deleted by its creator; an object assigned and one defined with a value descriptor are read; the same members on
 * one of the module's own nodes are reached, as they always were; an explicit deny still wins; and a deleted
 * created member can be created again as its creator's.
 *
 * Fixture: `api_tests/api_test_self_top_owner` — the base module is `api_test_self_top_owner/api`.
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { withSuppressedSlothletErrorOutputSync } from "../../setup/vitest-helper.mjs";

// Resolved directly, as the suites that keep a fixture of their own do (see reload-leaf-file-registry).
const BASE = path.resolve(__dirname, "../../../../api_tests/api_test_self_top_owner/api");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

/** The owner grant on, every default denied, no rules. */
const DENY_OWNER = { policy: "deny", owner: true, rules: [] };

describe.each(CONFIGS)("members a module creates at the top of self — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the base module with the permissions config given.
	 * @param {object} [permissions=DENY_OWNER] - The permissions config.
	 * @param {object} [extra={}] - Further instance options (hooks, and the like).
	 * @returns {Promise<object>} The composed api.
	 */
	async function load(permissions = DENY_OWNER, extra = {}) {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions, ...extra });
		return api;
	}

	it("lets its creator read, write and delete an accessor it defined at the top of self", async () => {
		await load();
		expect(api.leaf.defineAcc()).toBe("done");
		expect(withSuppressedSlothletErrorOutputSync(() => api.leaf.read("acc"))).toBe(1);
		expect(withSuppressedSlothletErrorOutputSync(() => api.leaf.writeAcc())).toBe("done");
		expect(withSuppressedSlothletErrorOutputSync(() => api.leaf.remove("acc"))).toBe(true);
	});

	it("lets its creator read an object it assigned at the top of self", async () => {
		await load();
		expect(api.leaf.assignMade()).toBe("done");
		expect(withSuppressedSlothletErrorOutputSync(() => api.leaf.read("made"))).toBe(1);
	});

	it("lets its creator read an object it defined with a value descriptor at the top of self", async () => {
		await load();
		expect(api.leaf.defineGiven()).toBe("done");
		expect(withSuppressedSlothletErrorOutputSync(() => api.leaf.read("given"))).toBe(2);
	});

	it("reaches the same members on one of the module's own nodes", async () => {
		await load();
		expect(withSuppressedSlothletErrorOutputSync(() => api.own.write())).toBe("done");
		expect(withSuppressedSlothletErrorOutputSync(() => api.own.read())).toBe(5);
	});

	it("still refuses the member an explicit deny names", async () => {
		await load();
		expect(api.leaf.defineAcc()).toBe("done");
		// The rules answer before the owner grant: an explicit deny takes the member away from its owner again.
		api.slothlet.permissions.rules.add({ caller: "leaf.**", target: "acc", effect: "deny" });
		expect(withSuppressedSlothletErrorOutputSync(() => api.leaf.read("acc"))).toBe("PERMISSION_DENIED");
		expect(withSuppressedSlothletErrorOutputSync(() => api.leaf.writeAcc())).toBe("PERMISSION_DENIED");
	});

	it("records a member created again after its delete as its creator's", async () => {
		await load();
		expect(api.leaf.defineAcc()).toBe("done");
		expect(withSuppressedSlothletErrorOutputSync(() => api.leaf.remove("acc"))).toBe(true);
		expect(api.leaf.defineAcc()).toBe("done");
		expect(withSuppressedSlothletErrorOutputSync(() => api.leaf.read("acc"))).toBe(1);
	});

	it("owns the member its unpinned hook handler defined at the top of the api the hook hands it", async () => {
		// The handler registers against a path the built-in baseline would refuse it: the rule lets it arm the hook.
		await load(
			{ ...DENY_OWNER, rules: [{ caller: "hook.**", target: "leaf.defineAcc:before", effect: "allow" }] },
			{
				hook: { enabled: true, pin: false }
			}
		);
		expect(api.hook.arm()).toBe("done");
		// The host fires the hook; the handler runs with no module executing and defines at the top of the root
		// view it was handed, whose reader is `hook` — the write check passes as the reader.
		expect(api.leaf.defineAcc()).toBe("done");
		expect(withSuppressedSlothletErrorOutputSync(() => api.hook.readHooked())).toBe(3);
	});

	it("owns the member its unpinned hook handler assigned at the top of the api the hook hands it", async () => {
		await load(
			{ ...DENY_OWNER, rules: [{ caller: "hook.**", target: "leaf.defineAcc:before", effect: "allow" }] },
			{
				hook: { enabled: true, pin: false }
			}
		);
		expect(api.hook.arm()).toBe("done");
		expect(api.leaf.defineAcc()).toBe("done");
		expect(withSuppressedSlothletErrorOutputSync(() => api.hook.readAssigned())).toBe(4);
	});
});
