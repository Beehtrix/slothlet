/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2059_tostringtag/px.mjs
 *	@Date: 2026-12-22T05:56:01-08:00 (1797947761)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T05:56:01-08:00 (1797947761)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

const seen = [];

export default new Proxy(
	{ a: 1 },
	{
		get(t, k, r) {
			seen.push(`get:${String(k)}`);
			return Reflect.get(t, k, r);
		},
		has(t, k) {
			seen.push(`has:${String(k)}`);
			return Reflect.has(t, k);
		},
		ownKeys(t) {
			seen.push("ownKeys");
			return Reflect.ownKeys(t);
		},
		getOwnPropertyDescriptor(t, k) {
			seen.push(`gopd:${String(k)}`);
			return Reflect.getOwnPropertyDescriptor(t, k);
		},
		getPrototypeOf(t) {
			seen.push("getPrototypeOf");
			return Reflect.getPrototypeOf(t);
		}
	}
);

export const log = seen;
