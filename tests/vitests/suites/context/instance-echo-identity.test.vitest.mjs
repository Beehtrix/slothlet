/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/instance-echo-identity.test.vitest.mjs
 *	@Date: 2026-12-14T02:49:30-08:00 (1797245370)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T03:04:48-08:00 (1797246288)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A class instance's own code that answers with its receiver hands back the node, on both runtimes
 * (#1448).
 *
 * @description
 * `api.m.box.me === api.m.box` — a getter of an exported class instance that returns `this` — held on the live runtime
 * and in plain JavaScript, but on the async runtime the instance came back as its #328 context wrapper instead of the
 * node: the async handback wraps every class instance a module's code returns, so the receiver's own instance was
 * wrapped where the live runtime hands it back raw and the read's own cycle check maps it to the node. The handback
 * now answers the node for an instance the node itself fronts, as the read of it does, on both runtimes, with the
 * permission system off and on. A method that returns `this` answers the node the same way on the async runtime; the
 * live runtime hands a method's receiver back as the instance itself with the permission system off, so its private
 * fields survive (#597, #625) — which the contrast row pins — and answers the node with the system on, where the
 * result is attributed. A member is held to the node's own rules through the node the getter handed back exactly as it
 * is read directly: a module denied the member is refused both ways, while the host's own reads are not gated. Eager
 * and lazy mode, async and live runtime.
 * @module tests/vitests/suites/context/instance-echo-identity
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_instance_echo_identity/mod");
const DENIED = "PERMISSION_DENIED";

const DENY_STORE = [{ caller: "guest.**", target: "box.store", effect: "deny" }];
const MATRIX = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"])
		for (const permissions of [null, { policy: "allow", rules: DENY_STORE }]) MATRIX.push({ mode, runtime, permissions });

/**
 * Boot the fixture with the box module and the guest loaded, under the matrix's settings.
 * @param {object} settings - Mode, runtime and permissions.
 * @returns {Promise<object>} The api.
 */
async function boot({ mode, runtime, permissions }) {
	const api = await slothlet({
		base: FIXTURE,
		mode,
		runtime,
		silent: true,
		...(permissions ? { permissions } : {})
	});
	await api.box;
	await api.guest.probe();
	return api;
}

/** What reading a member answers, or the error code reading it threw. */
const read = (node, member) => {
	try {
		return { value: node[member] };
	} catch (error) {
		return { code: error.code ?? error.message };
	}
};

describe.each(MATRIX)("a class instance's own echo answers the node > $mode / $runtime / permissions $permissions", (settings) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = undefined;
	});

	it("a getter that returns this gives back the node", async () => {
		api = await boot(settings);
		const box = await api.box;
		expect(box.me).toBe(box);
		// Every read of the getter runs it again, and each answers the node.
		expect(box.me).toBe(box);
	});

	it("a member is held to the node's own rules through the echo as it is directly", async () => {
		api = await boot(settings);
		const box = await api.box;
		// The host's own reads are not gated: the member answers through `this` as it does directly.
		expect(read(box, "store")).toEqual({ value: 1 });
		const me = box.me;
		expect(read(me, "store")).toEqual({ value: 1 });
		// A module the rules deny the member is refused both ways, and the echo it reads through is still the node.
		const denied = settings.permissions ? DENIED : 1;
		expect(await api.guest.probe()).toEqual({ me: true, who: true, store: denied, throughThis: denied });
	});
});

describe.each(MATRIX.filter(({ runtime }) => runtime === "async"))(
	"a method of the instance that returns this answers the node on the async runtime > $mode / permissions $permissions",
	(settings) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = undefined;
		});

		it("a method that returns this gives back the node", async () => {
			api = await boot(settings);
			const box = await api.box;
			expect(box.who()).toBe(box);
		});

		it("an async method that returns this gives back the node", async () => {
			api = await boot(settings);
			const box = await api.box;
			expect(await box.whoAsync()).toBe(box);
		});
	}
);

describe.each(MATRIX.filter(({ runtime, permissions }) => runtime === "live" && permissions === null))(
	"with the permission system off, the live runtime hands a method's receiver back as the instance itself > $mode",
	(settings) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = undefined;
		});

		// Deliberate (#597, #625): a module's method comes back raw so the instance's private fields survive, as the
		// getter's echo is not part of. The instance is what the reader would hold outside a run.
		it("a method that returns this hands back the instance, not the node", async () => {
			api = await boot(settings);
			const box = await api.box;
			const who = box.who();
			expect(who).not.toBe(box);
			// The instance handed back runs the class's own code with itself as `this`.
			expect(who.who()).toBe(who);
		});
	}
);

describe.each(MATRIX.filter(({ runtime, permissions }) => runtime === "live" && permissions !== null))(
	"with the permission system on, a method of the instance answers the node on the live runtime > $mode",
	(settings) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = undefined;
		});

		it("a method that returns this gives back the node", async () => {
			api = await boot(settings);
			const box = await api.box;
			expect(box.who()).toBe(box);
		});
	}
);
