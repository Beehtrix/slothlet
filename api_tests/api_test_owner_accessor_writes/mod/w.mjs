/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_owner_accessor_writes/mod/w.mjs
 *	@Date: 2026-12-13T12:42:00-08:00 (1797194520)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T12:59:13-08:00 (1797195553)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

const attempt = (fn) => {
	try {
		fn();
		return "ok";
	} catch (error) {
		return error?.code ?? error?.name ?? "threw";
	}
};

/**
 * Writes the module's own accessor and its own data member, on the shallow object and the deep instance, and reads
 * the accessor and the data member it wrote back.
 * @returns {Promise<{shallowSx: string, shallowStore: string, deepSx: string, deepStore: string, read: string|number, readStore: string|number, readDeepStore: string|number}>} The answers.
 */
export async function detail() {
	const out = {};
	out.shallowSx = attempt(() => (self.m.objs.shallow.sx = 9));
	out.shallowStore = attempt(() => (self.m.objs.shallow.store = 9));
	out.deepSx = attempt(() => (self.m.objs.deep.sx = 9));
	out.deepStore = attempt(() => (self.m.objs.deep.store = 9));
	let read;
	try {
		read = self.m.objs.shallow.sx;
	} catch (error) {
		read = error?.code ?? error?.name ?? "threw";
	}
	out.read = read;
	for (const [name, get] of Object.entries({ readStore: () => self.m.objs.shallow.store, readDeepStore: () => self.m.objs.deep.store })) {
		try {
			out[name] = get();
		} catch (error) {
			out[name] = error?.code ?? error?.name ?? "threw";
		}
	}
	return out;
}

/** Reads the members the module owns, without writing. */
export async function readOwn() {
	const out = {};
	for (const [name, get] of Object.entries({
		shallowSx: () => self.m.objs.shallow.sx,
		shallowStore: () => self.m.objs.shallow.store,
		deepSx: () => self.m.objs.deep.sx,
		deepStore: () => self.m.objs.deep.store
	})) {
		try {
			out[name] = get();
		} catch (error) {
			out[name] = error?.code ?? error?.name ?? "threw";
		}
	}
	return out;
}
