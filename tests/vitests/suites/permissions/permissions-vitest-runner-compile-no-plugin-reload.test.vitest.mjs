/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-vitest-runner-compile-no-plugin-reload.test.vitest.mjs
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
 * @fileoverview vitest's own compile of a file a reload is loading, with the permission system on, under vitest with no
 * slothlet plugin (only `server.deps.inline`), and module code compiling under that file's name while the load runs.
 *
 * With no worker setup recording what the vitest server sends, the first compile of each load is decided by the code
 * making it, and nothing else about a compile is known but its name. Once the load's file was compiled, code of another
 * module compiling under the very name the runner compiled it under is placed as the file's code and refused. When two
 * reloads import under one stamp, vitest compiles the file once; the second load's compile is never made, and code of
 * another module compiling under the file's name without that stamp is still refused.
 */

import { describe, it, expect } from "vitest";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const CONFIG = path.join(ROOT, "api_tests", "api_test_vitest_runner_compile_no_plugin_reload", "vitest.config.mjs");
const VITEST = path.join(ROOT, "node_modules", "vitest", "vitest.mjs");
const CONFIGS = ["eager/async", "eager/live"];
const REFUSED = { ok: false, code: "PERMISSION_CAPABILITY_REFUSED" };

/**
 * The environment for the fixture's vitest: this worker's, without the variables that tell a process it is already a
 * vitest worker.
 * @returns {Record<string, string>} The environment.
 */
function childEnv() {
	const env = { ...process.env };
	for (const key of Object.keys(env)) if (key.startsWith("VITEST") || key === "TINYPOOL_WORKER_ID") delete env[key];
	return env;
}

describe("vitest runner compile during a reload — no slothlet plugin, only server.deps.inline", () => {
	const result = spawnSync(process.execPath, ["--conditions=slothlet-dev", VITEST, "run", "--config", CONFIG], {
		cwd: ROOT,
		env: childEnv(),
		encoding: "utf8",
		timeout: 300000
	});
	const line = stripVTControlCharacters(String(result.stdout))
		.split("\n")
		.find((text) => text.startsWith("RELOAD-COMPILE "));
	const out = line ? JSON.parse(line.slice("RELOAD-COMPILE ".length)) : {};

	it("runs the fixture's vitest cleanly", () => {
		expect(line).toBeDefined();
		expect(result.status).toBe(0);
		expect(Object.keys(out)).toHaveLength(CONFIGS.length);
	});

	it.each(CONFIGS)("refuses another module's compile under the name the runner compiled the loading file under — %s", (config) => {
		expect(out[config]?.repeat).toEqual({ reload: "settled", result: REFUSED });
	});

	it.each(CONFIGS)("refuses another module's compile under a renamed name while two reloads share a stamp — %s", (config) => {
		const renamed = out[config]?.renamed;
		expect(renamed?.shared).toBe(true);
		expect(renamed.reloads.every((answer) => answer === "settled")).toBe(true);
		expect(renamed.results.every((entry) => entry?.ok === false && entry.code === REFUSED.code)).toBe(true);
		expect(renamed.results.at(-1)).toEqual(REFUSED);
	});
});
