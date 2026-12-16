/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_echo_identity/mod/guest.mjs
 *	@Date: 2026-12-14T02:48:53-08:00 (1797245333)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-16T00:17:30-08:00 (1797409050)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/** What reading a member answers, or the error code reading it threw. */
const attempt = (fn) => {
	try {
		return fn();
	} catch (error) {
		return error.code ?? error.message;
	}
};

export function probe() {
	const box = self.box;
	return {
		me: box.me === box,
		who: box.who() === box,
		store: attempt(() => box.store),
		throughThis: attempt(() => box.me.store)
	};
}
