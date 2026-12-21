/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_json_walk/api/data/data.mjs
 *	@Date: 2026-12-13T20:11:54-08:00 (1797221514)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T05:06:45-08:00 (1797772005)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** A class whose instances serialize through the prototype's own `toJSON`. */
class Box {
	v = 1;
	toJSON() {
		return { box: 1 };
	}
}

/** The object the rows write and serialize. */
export const obj = { x: 7, deep: { a: 1 }, secret: "s" };

/** An object holding a class instance with a prototype `toJSON`. */
export const mix = { n: 1, i: new Box() };

/** An object of a thousand members. */
export const big = Object.fromEntries(Array.from({ length: 1000 }, (_, index) => [`k${index}`, index]));

/** An object no row's write touches. */
export const other = { o: 1 };

/** The reads the counting accessors saw: one entry per read, holding the object it ran on. */
const readsLog = [];

/** An object whose members count the reads made of them. */
export const gated = {
	get a() {
		readsLog.push(this);
		return 1;
	},
	get b() {
		readsLog.push(this);
		return 2;
	}
};

/** The reads the counting accessors saw since the last check; checking clears them. */
export const reads = () => {
	const seen = readsLog.slice();
	readsLog.length = 0;
	return seen;
};
