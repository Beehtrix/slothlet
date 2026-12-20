/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1639_resumed_call_run_callback/q/q.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T09:31:08-08:00 (1797787868)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** Fixture for #1639: a leaf that runs the function it is handed, as its own call. */
export const hand = (fn) => fn();
