/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_cyclic_export/data.mjs
 *	@Author: Nate Corcoran <CLDMV>
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module exporting an object that holds itself, for serialization cycle tests (#1519).
 */

const c = { v: 1 };
c.self = c;
export { c };
