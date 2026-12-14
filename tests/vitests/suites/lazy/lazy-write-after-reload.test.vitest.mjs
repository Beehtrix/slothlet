/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-write-after-reload.test.vitest.mjs
 *	@Date: 2026-11-03T08:06:32-08:00 (1793721992)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-28T04:32:01-08:00 (1795869121)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A change queued through a stand-in of a lazy node whose load is still going is applied when that load
 * ends, whichever reload came between (#1486): the setter it runs writes through a stand-in for a member that refuses
 * the write, and awaiting that stand-in rejects with `LAZY_WRITE_REFUSED`, as it does with no reload at all. The reload
 * is the mount's own path (`relay.b`, a sibling of the node loading), the mount (`relay`), and the base (`.`).
 *
 * Fixture `api_tests/api_test_lazy_unloaded_write`: the `relay` folder, whose `a/w.mjs` waits for the test to open a
 * gate while it loads and holds an object with a setter that writes `g` on the node the test hands over.
 * @module tests/vitests/suites/lazy/lazy-write-after-reload
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const FIXTURE = TEST_DIRS.API_TEST_LAZY_UNLOADED_WRITE;
const RELAY = Symbol.for("slothlet.test.i653.relay");
const GATE = Symbol.for("slothlet.test.i653.relayGate");
const HELD_GATE = Symbol.for("slothlet.test.i1486.heldGate");
const HELD_ROOT = path.join(process.cwd(), "tmp", "lazy-write-after-reload");
const HELD_FILE = path.join(HELD_ROOT, "mnt", "f", "y.mjs");

/**
 * Write the held-reference fixture: `f/y.mjs` waits for the test to open its gate while it loads, then answers a version.
 * @param {string} version - What `y()` answers.
 * @returns {void}
 */
function writeHeld(version) {
	mkdirSync(path.dirname(HELD_FILE), { recursive: true });
	writeFileSync(
		HELD_FILE,
		`await globalThis[Symbol.for("slothlet.test.i1486.heldGate")];\nexport function y() {\n\treturn "${version}";\n}\n`
	);
}

/**
 * Report what awaiting a value gives: `"ok"` or the code it rejected with.
 * @param {*} value - What to await.
 * @returns {Promise<string>} The outcome.
 */
async function settled(value) {
	try {
		await value;
		return "ok";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

describe.each([{ runtime: "async" }, { runtime: "live" }])(
	"a change queued on a node still loading, across a reload (#1486) — $runtime",
	({ runtime }) => {
		let api;

		afterEach(async () => {
			delete globalThis[HELD_GATE];
			delete globalThis[RELAY];
			delete globalThis[GATE];
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		it.each([
			["relay.b", false],
			[".", true],
			[null, false]
		])("is applied when the load ends, and refused as it is with no reload (reload %s)", async (reloadPath, waitsForLoad) => {
			let open;
			globalThis[GATE] = new Promise((resolve) => {
				open = resolve;
			});
			api = await slothlet({ base: path.join(FIXTURE, "base"), mode: "lazy", runtime, silent: true, diagnostics: true });
			await api.slothlet.api.add("relay", path.join(FIXTURE, "relay"), { id: "relay" });
			await api.relay;
			// Queued on `a`, whose load waits on the gate. Replayed once it loads, the setter writes through the api as it is by
			// then: below a node `a` that loaded, through a stand-in for `a.deep`.
			api.relay.a.w.obj.s = 1;
			let held;
			globalThis[RELAY] = () => (held = api.relay.a.deep.t.getterOnly);
			// A reload of the mount or the base waits for the load in flight, so it is started now and awaited once the gate is open.
			const reloaded = reloadPath === null ? null : api.slothlet.api.reload(reloadPath);
			if (!waitsForLoad) await reloaded;
			delete globalThis[GATE];
			open();
			await reloaded;
			await api.relay.a.w;
			// The setter ran: it handed the node it wrote through to the test.
			expect(held).toBeDefined();
			expect(await settled(held)).toBe("LAZY_WRITE_REFUSED");
		});

		it("answers a reference held to a folder still loading at the reload as it answers a read of the path (reload mnt)", async () => {
			rmSync(HELD_ROOT, { recursive: true, force: true });
			writeHeld("v1");
			let open;
			globalThis[HELD_GATE] = new Promise((resolve) => {
				open = resolve;
			});
			api = await slothlet({ base: path.join(FIXTURE, "base"), mode: "lazy", runtime, silent: true, diagnostics: true });
			await api.slothlet.api.add("mnt", path.join(HELD_ROOT, "mnt"), { id: "mnt" });
			await api.mnt;
			const held = api.mnt.f;
			// Reading a member of the folder starts its load, which waits on the gate.
			void held.y;
			writeHeld("v2");
			const reloaded = api.slothlet.api.reload("mnt");
			delete globalThis[HELD_GATE];
			open();
			await reloaded;
			await settled(held);
			expect(await api.mnt.f.y()).toBe("v2");
			expect(await held.y()).toBe("v2");
		});
	}
);

afterAll(() => {
	rmSync(HELD_ROOT, { recursive: true, force: true });
});
