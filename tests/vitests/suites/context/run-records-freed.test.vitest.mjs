/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-records-freed.test.vitest.mjs
 *	@Date: 2026-12-19T23:41:56-08:00 (1797752516)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T00:25:30-08:00 (1797755130)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run that stores or writes keeps no view once it has ended: the views `run.self` handed its callback
 * are collectable after the run's work is done and its copy is torn down, whether or not the instance is shut down.
 *
 * @description
 * Plain JS is the reference: the callback of a finished run holds nothing, and the run's own record — which holds its
 * views — is dropped once the run's copy is torn down. Nothing of the instance or the runtime may keep a run's views
 * after that, and `shutdown()` must leave nothing behind either.
 *
 * Fixture (written at run time): `api/data.mjs`, `box` (an object the run reads and writes into).
 */
import path from "node:path";
import vm from "node:vm";
import v8 from "node:v8";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-records-freed");
const BASE = path.join(ROOT, "api");

/**
 * How many storing runs the sample takes its views from.
 * @type {number}
 */
const RUNS = 40;

/**
 * The host's own scheduler, taken before any instance patches the globals.
 */
const rawSetImmediate = globalThis.setImmediate;
const rawSetTimeout = globalThis.setTimeout;

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(BASE, { recursive: true });
	writeFileSync(path.join(BASE, "data.mjs"), ["export const box = { inner: { n: 0 } };", ""].join("\n") + "\n");
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * Let the work queued now run, then collect garbage several times.
 * @returns {Promise<void>}
 */
async function collect() {
	v8.setFlagsFromString("--expose-gc");
	const gc = globalThis.gc ?? vm.runInNewContext("gc");
	for (let round = 0; round < 8; round++) {
		for (let step = 0; step < 3; step++) await new Promise((resolve) => rawSetImmediate(resolve));
		gc();
		await new Promise((resolve) => rawSetTimeout(resolve, 10));
	}
}

/**
 * Wait for the runs closed to be torn down: a run's copy closes once the run has returned and its work is done, a few
 * turns after.
 * @returns {Promise<void>}
 */
async function settled() {
	for (let turn = 0; turn < 50; turn++) await new Promise((resolve) => rawSetImmediate(resolve));
}

/**
 * How many of the sampled views are still alive.
 * @param {Array<WeakRef<object>>} refs - The sampled views.
 * @returns {number} The count.
 */
function aliveOf(refs) {
	let alive = 0;
	for (let index = 0; index < refs.length; index++) if (refs[index].deref() !== undefined) alive++;
	return alive;
}

describe.each([{ runtime: "async" }, { runtime: "live" }])(
	"a run that stores or writes keeps no view once it has ended — $runtime",
	({ runtime }) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = null;
		});

		it(`views handed to a finished run's callback are collected while the instance lives on`, async () => {
			api = await slothlet({ base: BASE, runtime, mode: "eager", silent: true });
			await api.data.box;
			await collect();
			const refs = [];
			for (let index = 0; index < RUNS; index++) {
				await api.slothlet.context.run.self({}, (view) => {
					view.x = view.data.box;
					view.ns = {};
					view.ns.p = { q: index };
					view.x.inner.n = index;
					if (index % 5 === 0) refs.push(new WeakRef(view));
				});
			}
			await settled();
			await collect();
			expect(aliveOf(refs)).toBe(0);
		}, 60000);

		it(`views handed to finished runs are collected once the instance has shut down`, async () => {
			api = await slothlet({ base: BASE, runtime, mode: "eager", silent: true });
			await api.data.box;
			await collect();
			const refs = [];
			for (let index = 0; index < RUNS; index++) {
				await api.slothlet.context.run.self({}, (view) => {
					view.x = view.data.box;
					view.ns = {};
					view.ns.p = { q: index };
					view.x.inner.n = index;
					if (index % 5 === 0) refs.push(new WeakRef(view));
				});
			}
			await api.slothlet.shutdown();
			await settled();
			await collect();
			expect(aliveOf(refs)).toBe(0);
			// Shut down: afterEach would shut the ended instance down a second time.
			api = null;
		}, 60000);
	}
);
