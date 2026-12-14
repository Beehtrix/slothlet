/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_echo_identity/mod/box.mjs
 *	@Date: 2026-12-14T02:32:09-08:00 (1797244329)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T02:57:49-08:00 (1797245869)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

class Box {
	constructor() {
		this.store = 1;
		this.twin = { n: 2 };
	}
	get me() {
		return this;
	}
	get twinEcho() {
		return this.twin;
	}
	who() {
		return this;
	}
	async whoAsync() {
		return this;
	}
}

export default new Box();
