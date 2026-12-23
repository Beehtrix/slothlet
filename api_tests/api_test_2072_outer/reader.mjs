/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2072_outer/reader.mjs
 *	@Date: 2026-12-22T00:00:00-08:00 (1797926400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T09:49:18-08:00 (1798048158)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Stringify `self.outer` from inside the instance, answering what the walk did.
 * @returns {{ok: boolean, json?: string, code?: string, last?: string}} What the walk did.
 */
export function stringifyOuter() {
	try {
		return { ok: true, json: JSON.stringify(self.outer) };
	} catch (error) {
		return { ok: false, code: error?.code, last: error.message.split("\n").at(-1).trim() };
	}
}

/**
 * Read `self.outer[2].up` from inside the instance, answering the value or the code of what it threw.
 * @returns {string|number} What the read answers.
 */
export function readUp() {
	try {
		const up = self.outer[2].up;
		return up === self.outer ? "same node" : "other";
	} catch (error) {
		return error?.code ?? "threw";
	}
}

/**
 * Read under the cycle member, `self.outer[2].up[0]`, answering the value or the code of what it threw.
 * @returns {string|number} What the read answers.
 */
export function readUpUnder() {
	try {
		return self.outer[2].up[0];
	} catch (error) {
		return error?.code ?? "threw";
	}
}
