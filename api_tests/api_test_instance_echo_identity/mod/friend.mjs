/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_echo_identity/mod/friend.mjs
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

/** A module no rule refuses anything: its node handed to a method of the instance reaches the private field. */
export function peek() {
	const box = self.box;
	return box.peek(box.me);
}
