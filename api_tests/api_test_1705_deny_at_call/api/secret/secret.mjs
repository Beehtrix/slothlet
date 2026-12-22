/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1705_deny_at_call/api/secret/secret.mjs
 *	@Date: 2026-12-21T22:51:52-08:00 (1797922312)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T00:04:37-08:00 (1797926677)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module the rules deny: a callable leaf and a folder.
 */
export default {
	/**
	 * A callable leaf the other modules and the host call.
	 * @returns {string} A fixed answer.
	 */
	peek() {
		return "peek";
	},
	/**
	 * A second callable leaf, read at the call sites that name it by other routes.
	 * @returns {string} A fixed answer.
	 */
	poke() {
		return "poke";
	}
};
