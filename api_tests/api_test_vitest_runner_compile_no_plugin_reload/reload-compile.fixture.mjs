/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_vitest_runner_compile_no_plugin_reload/reload-compile.fixture.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T00:00:00-08:00 (1797667200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Run by `permissions-vitest-runner-compile-no-plugin-reload` in a vitest of its own, with no slothlet
 * plugin: reloads `d1.d2` with the permission system on and, from the `loader.import` option, has `d1.m.compile` (the
 * one leaf `capability:code` is opened for) compile under the name of the file the reload is loading. Prints what each
 * config gave as one JSON line.
 *
 * - `repeat`: after vitest's runner compiled the loading file, a compile under the very name it compiled under.
 * - `renamed`: two reloads that import under one stamp, which vitest compiles once; then, while the second load runs, a
 *   compile under the file's name with the stamp dropped and a parameter added. Rounds run until the two reloads share
 *   a stamp (`shared`).
 * @module api_test_vitest_runner_compile_no_plugin_reload.reload-compile
 */
import { it } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const BASE = path.join(path.dirname(fileURLToPath(import.meta.url)), "api");
const PERMISSIONS = {
	mode: "on",
	policy: "deny",
	rules: [
		{ caller: "d1.m.compile", target: "capability:code", effect: "allow" },
		{ caller: "d1.d2.**", target: "d1.m.**", effect: "allow" }
	]
};
const ROUNDS = 100;

const code = (error) => `ERR:${error?.cause?.code ?? error?.code ?? error?.name}`;
const call = (fn) => Promise.resolve().then(fn).catch(code);
// A reload that settles answers nothing; it is written as "settled" so the JSON line keeps it.
const settled = (answer) => (answer === undefined ? "settled" : answer);

/**
 * The name vitest's runner compiles a file URL under: the file's path with the URL's query.
 * @param {string} url - The URL.
 * @returns {string} The name.
 */
function runnerName(url) {
	const parsed = new URL(url);
	return `${fileURLToPath(`${parsed.protocol}//${parsed.host}${parsed.pathname}`)}${parsed.search}`;
}

/**
 * Whether a URL the loader imports is the reloaded file's (a reload of `d1.d2` rebuilds the root module, so the other
 * file is imported again too).
 * @param {string} url - The URL.
 * @returns {boolean} True for `d1/d2/leaf.mjs`.
 */
const isLeaf = (url) => new URL(url).pathname.endsWith("/d1/d2/leaf.mjs");

/**
 * A promise and the function that settles it.
 * @returns {{promise: Promise<void>, open: function(): void}} The gate.
 */
function gate() {
	let open;
	const promise = new Promise((resolve) => {
		open = resolve;
	});
	return { promise, open };
}

/**
 * One reload of `d1.d2` whose import, once vitest's runner compiled the file, compiles under the same name.
 * @param {string} mode - The mode.
 * @param {string} runtime - The runtime.
 * @returns {Promise<object>} What the reload answered and the compile gave.
 */
async function repeat(mode, runtime) {
	let api = null;
	let armed = false;
	let result = null;
	const importer = async (url) => {
		if (!armed || !isLeaf(url)) return import(url);
		const module = await import(url);
		result = await api.d1.m.compile(runnerName(url));
		return module;
	};
	api = await slothlet({ base: BASE, mode, runtime, silent: true, loader: { import: importer }, permissions: PERMISSIONS });
	try {
		armed = true;
		const reload = settled(await call(() => api.slothlet.api.reload("d1.d2")));
		return { reload, result };
	} finally {
		await api.slothlet.shutdown();
	}
}

/**
 * Two reloads of `d1.d2` at once, round after round until they import under one stamp; in each round the second
 * reload's import, after the first reload's import, compiles under the file's name with the stamp dropped.
 * @param {string} mode - The mode.
 * @param {string} runtime - The runtime.
 * @returns {Promise<object>} Whether a round shared a stamp, what the reloads answered and what the compiles gave.
 */
async function renamed(mode, runtime) {
	let api = null;
	let round = null;
	const importer = async (url) => {
		if (round === null || !isLeaf(url)) return import(url);
		const index = round.count++;
		round.urls.push(url);
		if (index === 0) {
			const module = await import(url);
			round.firstImported.open();
			return module;
		}
		await round.firstImported.promise;
		const module = await import(url);
		const name = new URL(url);
		name.searchParams.delete("_reload");
		name.searchParams.set("renamed", "1");
		round.result = await api.d1.m.compile(runnerName(name.href));
		return module;
	};
	api = await slothlet({ base: BASE, mode, runtime, silent: true, loader: { import: importer }, permissions: PERMISSIONS });
	const out = { shared: false, reloads: [], results: [] };
	try {
		for (let index = 0; index < ROUNDS && !out.shared; index++) {
			round = { count: 0, urls: [], firstImported: gate(), result: null };
			const answers = await Promise.all([call(() => api.slothlet.api.reload("d1.d2")), call(() => api.slothlet.api.reload("d1.d2"))]);
			const stamps = round.urls.map((url) => new URL(url).searchParams.get("_reload"));
			out.reloads.push(...answers.map(settled));
			out.results.push(round.result);
			out.shared = stamps.length === 2 && stamps[0] === stamps[1];
			round = null;
		}
		return out;
	} finally {
		await api.slothlet.shutdown();
	}
}

it("reports every config", async () => {
	const out = {};
	for (const runtime of ["async", "live"]) {
		const config = `eager/${runtime}`;
		try {
			out[config] = { repeat: await repeat("eager", runtime), renamed: await renamed("eager", runtime) };
		} catch (error) {
			out[config] = { error: error?.code ?? String(error?.message ?? error) };
		}
	}
	process.stdout.write(`RELOAD-COMPILE ${JSON.stringify(out)}\n`);
});
