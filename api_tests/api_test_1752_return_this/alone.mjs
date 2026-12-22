/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1752_return_this/alone.mjs
 *	@Date: 2026-12-22T15:00:46-08:00 (1797980446)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T15:02:23-08:00 (1797980543)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The class instance the issue's shape asks about: a default export whose methods hand `this` and the
 * captured instance back, read by the host and by a module through `self`.
 */
class Box {
	self() {
		return this;
	}

	async selfAsync() {
		return this;
	}

	captured() {
		return box;
	}
}

const box = new Box();
export default box;
