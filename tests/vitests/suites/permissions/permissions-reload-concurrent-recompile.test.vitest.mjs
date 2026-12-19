/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-reload-concurrent-recompile.test.vitest.mjs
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
 * @fileoverview Two concurrent reloads of one path in eager mode both settle when the file one reload is loading is
 * compiled a second time under the same name before the other reload's load compiles it (#1565).
 *
 * @description
 * Under vitest a loading file is compiled by vitest's module runner, and that compile is allowed once per load. The
 * shared server can send a module under load again, and the runner then compiles it a second time under the name the
 * load was compiled under. That repeat belongs to the load that was compiled under the name: it must not use up the
 * allowance of the other load of the file, whose own compile would then be refused.
 *
 * The order is forced with the `loader.import` option and gates the test controls: the first reload's import waits
 * until the second reload's load has started, imports the file, drops vitest's module cache and imports it again (a
 * second compile under the same name), and only then lets the second reload's import go ahead. The second import is
 * made under a reload stamp of its own, as when the two reloads take different stamps, so it is a compile of its own
 * name. Fixture (written to tmp/): `d1/d2/leaf.mjs` exports `f()`, which answers `"leaf"`.
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterAll, vi } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "permissions-reload-concurrent-recompile");
const API = path.join(ROOT, "api");

const MATRIX = [];
for (const runtime of ["live", "async"]) {
	for (const permissions of ["on", "off"]) MATRIX.push({ runtime, mode: "eager", permissions });
}

const code = (error) => `ERR:${error?.cause?.code ?? error?.code ?? error?.name}`;
const call = (fn) => Promise.resolve().then(fn).catch(code);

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
 * The same URL under a reload stamp of its own: the stamp one past the one it carries.
 * @param {string} url - The URL the loader imports.
 * @returns {string} The URL under the next stamp.
 */
function ownStamp(url) {
	const parsed = new URL(url);
	parsed.searchParams.set("_reload", String(Number(parsed.searchParams.get("_reload")) + 1));
	return parsed.href;
}

/**
 * An importer for the `loader.import` option that, once armed, holds the first import until the second import has
 * been asked for, compiles the first import's module twice, and then lets the second import go ahead.
 * @returns {{importer: function(string): Promise<object>, arm: function(): void, imports: string[]}} The importer.
 */
function racingImporter() {
	let armed = false;
	let count = 0;
	const secondAsked = gate();
	const firstRecompiled = gate();
	const imports = [];
	const importer = async (url) => {
		if (!armed) return import(url);
		const index = count++;
		imports.push(url);
		if (index === 0) {
			await secondAsked.promise;
			const module = await import(url);
			vi.resetModules();
			await import(url);
			firstRecompiled.open();
			return module;
		}
		if (index === 1) {
			secondAsked.open();
			await firstRecompiled.promise;
			return import(ownStamp(url));
		}
		return import(url);
	};
	return { importer, arm: () => (armed = true), imports };
}

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe("a repeat compile of one load leaves the other concurrent load its allowance (#1565)", () => {
	it.each(MATRIX)("both reloads answer and the leaf answers after them [$runtime/$mode/permissions $permissions]", async (entry) => {
		rmSync(ROOT, { recursive: true, force: true });
		mkdirSync(path.join(API, "d1", "d2"), { recursive: true });
		writeFileSync(path.join(API, "d1", "d2", "leaf.mjs"), 'export function f() {\n\treturn "leaf";\n}\n');
		const racing = racingImporter();
		const api = await slothlet({
			base: API,
			runtime: entry.runtime,
			mode: entry.mode,
			silent: true,
			loader: { import: racing.importer },
			...(entry.permissions === "on" ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {})
		});
		try {
			expect(await call(() => api.d1.d2.leaf.f())).toBe("leaf");
			racing.arm();
			const answers = await Promise.all([call(() => api.slothlet.api.reload("d1.d2")), call(() => api.slothlet.api.reload("d1.d2"))]);
			expect(racing.imports).toHaveLength(2);
			expect(answers).toEqual([undefined, undefined]);
			expect(await call(() => api.d1.d2.leaf.f())).toBe("leaf");
		} finally {
			await api.shutdown();
			rmSync(ROOT, { recursive: true, force: true });
		}
	});
});
