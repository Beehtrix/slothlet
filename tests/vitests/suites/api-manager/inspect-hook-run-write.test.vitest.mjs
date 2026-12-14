/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/inspect-hook-run-write.test.vitest.mjs
 *	@Date: 2026-12-14T00:00:00-08:00 (1797148800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T00:00:00-08:00 (1797148800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A value's own inspect hook called directly through a run's view writes where a method call writes (#1535).
 *
 * @description
 * Through a full-isolation run's view, a hook read off the node and called (`view.v.wrC[custom](2, {}, util.inspect)`)
 * takes the receiver a method call takes, so its write stays in the run: the run reads the changed value and the app,
 * after the run, reads the value as it was. A class with a `#private` field gets what its method call gets. The method call
 * is made on a fresh instance for comparison. Eager and lazy,
 * async and live, permissions off and on. A print through a run's view and a module's print inside a run are not asserted
 * here (#1542, #1543).
 */

import util from "node:util";
import path from "node:path";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const C = Symbol.for("nodejs.util.inspect.custom");

/** One class per shape: a hook and a method that do the same. */
const SOURCES = {
	wrC: `const C = Symbol.for("nodejs.util.inspect.custom");
class Wc {
	constructor() {
		this.a = 1;
	}
	bump() {
		this.a++;
		return "w" + this.a;
	}
	[C]() {
		this.a++;
		return "w" + this.a;
	}
}
export default new Wc();
`,
	wrP: `const C = Symbol.for("nodejs.util.inspect.custom");
class Wp {
	#p = 7;
	constructor() {
		this.a = 1;
	}
	bump() {
		this.a++;
		return "p" + this.#p + this.a;
	}
	[C]() {
		this.a++;
		return "p" + this.#p + this.a;
	}
}
export default new Wp();
`
};

const ASKS = {
	custom: (node) => node[C](2, {}, util.inspect),
	method: (node) => node.bump()
};

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		[false, true].map((permissions) => ({
			mode,
			runtime,
			permissions,
			name: `${mode} ${runtime} permissions ${permissions ? "on" : "off"}`
		}))
	)
);

describe.each(CONFIGS)(
	"a hook called through a run's view writes where a method writes (#1535) > $name",
	({ mode, runtime, permissions }) => {
		let base;
		let api;

		beforeAll(async () => {
			base = path.join("tmp", "inspect-hook-run-write", `${mode}-${runtime}-${permissions}-${process.pid}-${Date.now()}`);
		});

		afterAll(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			await rm(base, { recursive: true, force: true });
		});

		/**
		 * Ask the node through a full run's view on a fresh instance, and read what the run and the app hold after.
		 * @param {string} shape - The shape.
		 * @param {string} ask - `custom` or `method`.
		 * @returns {Promise<{answer: string, run: number, app: number}>} What the steps gave.
		 */
		async function steps(shape, ask) {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			const rules = permissions
				? { permissions: { caller: { provenance: false }, rules: [{ caller: "nobody.**", target: "nothing.**", effect: "deny" }] } }
				: {};
			// A directory of its own for each instance: a module is imported once per directory.
			const dir = path.join(base, `${shape}-${ask}`);
			await mkdir(path.join(dir, "v"), { recursive: true });
			await writeFile(path.join(dir, "v", `${shape}.mjs`), SOURCES[shape], "utf8");
			api = await slothlet({ base: dir, mode, runtime, silent: true, ...rules });
			await api.v;
			await api.v[shape];
			const inRun = await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				self: true,
				fn: async (view) => {
					await view.v;
					await view.v[shape];
					const answer = ASKS[ask](view.v[shape]);
					return { answer, run: view.v[shape].a };
				}
			});
			return { ...inRun, app: api.v[shape].a };
		}

		it("keeps the write of a hook called on a plain class in the run, as a method's is: the run reads it, the app does not", async () => {
			const method = await steps("wrC", "method");
			expect(method).toEqual({ answer: "w2", run: 2, app: 1 });
			expect(await steps("wrC", "custom")).toEqual(method);
		});

		it("gives a hook called on a class with a #private field what the method gives", async () => {
			const method = await steps("wrP", "method");
			expect(method.answer).toBe("p72");
			expect(await steps("wrP", "custom")).toEqual(method);
		});
	}
);
