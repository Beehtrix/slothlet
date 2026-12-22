/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1705_deny_at_call/api/caller/caller.mjs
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
 * @fileoverview A module that calls the denied module at each read site a call is written at.
 */
import { self } from "@cldmv/slothlet/runtime";
export default {
	/**
	 * Calls through a member read.
	 * @returns {*} The call's answer.
	 */
	dotted() {
		return self.secret.peek();
	},
	/**
	 * Calls through a bracket read.
	 * @returns {*} The call's answer.
	 */
	bracket() {
		return self.secret["peek"]();
	},
	/**
	 * Calls a leaf taken off the node by destructuring.
	 * @returns {*} The call's answer.
	 */
	destructured() {
		const { peek } = self.secret;
		return peek();
	},
	/**
	 * Calls through `apply`.
	 * @returns {*} The call's answer.
	 */
	applied() {
		return self.secret.peek.apply(self.secret, []);
	},
	/**
	 * Calls through `call`.
	 * @returns {*} The call's answer.
	 */
	called() {
		return self.secret.peek.call(self.secret);
	},
	/**
	 * Makes the call inside a `try` and reports where it ended.
	 * @returns {string} The refusal's code when the call threw, `returned` when it came back.
	 */
	guarded() {
		try {
			void self.secret.peek();
			return "returned";
		} catch (error) {
			return error.code;
		}
	},
	/**
	 * Chains `.catch` straight onto the call.
	 * @returns {*} What the chain answers.
	 */
	catchChained() {
		return self.secret.peek().catch(() => "caught");
	},
	/**
	 * Hands the call to `Promise.allSettled`.
	 * @returns {*} What it answers.
	 */
	allSettled() {
		return Promise.allSettled([self.secret.peek()]);
	},
	/**
	 * Hands the call to `Promise.all`.
	 * @returns {*} What it answers.
	 */
	all() {
		return Promise.all([self.secret.peek()]);
	},
	/**
	 * Hands the call to `Promise.race`.
	 * @returns {*} What it answers.
	 */
	race() {
		return Promise.race([self.secret.peek()]);
	},
	/**
	 * Hands the call to `Promise.any`.
	 * @returns {*} What it answers.
	 */
	any() {
		return Promise.any([self.secret.peek()]);
	},
	/**
	 * Calls an allowed module.
	 * @returns {*} The call's answer.
	 */
	allowed() {
		return self.open.ok();
	}
};
