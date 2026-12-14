/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_own_proxy_run/api/m/def.mjs
 *	@Date: 2026-12-13T16:52:38-08:00 (1797209558)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T17:27:07-08:00 (1797211627)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module's own Proxy as the file's default export: a Proxy the module made over its own object, whose
 * write-shaped traps are logged.
 * @module api_test_own_proxy_run/api/m/def
 */

import { logged, obj } from "../../lib.mjs";

export default logged("def", obj());
