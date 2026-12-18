/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1554_proxy_member_json/api/pd.mjs
 *	@Date: 2026-12-18T06:42:15-08:00 (1797604935)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T07:54:35-08:00 (1797609275)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The #1554 fixture: a module whose export holds a Proxy member over a module-private target `t`, and a control
 * the test calls to re-add a member on `t` from the module's side (outside the api).
 */
let t = { a: 1, o: { k: 1 } };

export default {
	deep: { l2: new Proxy(t, {}) },
	ctl: {
		readd(k, v) {
			t[k] = v;
		}
	}
};
