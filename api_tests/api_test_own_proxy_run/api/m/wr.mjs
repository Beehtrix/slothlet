/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_own_proxy_run/api/m/wr.mjs
 *	@Date: 2026-12-13T22:40:37-08:00 (1797230437)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T18:01:39-08:00 (1797300099)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module whose functions write through `self`, so a row can drive the module-side write path at the
 * module's own Proxy node (#1394).
 * @module api_test_own_proxy_run/api/m/wr
 */

import { self } from "@cldmv/slothlet/runtime";

export default {
	setN(value) {
		self.m.def.n = value;
	},
	defineDn(value) {
		Object.defineProperty(self.m.def, "dn", { value, writable: true, enumerable: true, configurable: true });
	},
	deleteN() {
		delete self.m.def.n;
	},
	setProto(proto) {
		Object.setPrototypeOf(self.m.def, proto);
	},
	hold() {
		self.held = self.m.def;
	},
	setHeld(value) {
		self.held.n = value;
	},
	grabHeld() {
		const t = self.held;
		return {
			set: (value) => Reflect.set(t, "n", value),
			define: (value) => Object.defineProperty(t, "dn", { value, writable: true, enumerable: true, configurable: true }),
			del: () => Reflect.deleteProperty(t, "n"),
			close: () => Object.preventExtensions(t),
			seal: () => Object.seal(t),
			freeze: () => Object.freeze(t),
			proto: (target) => Reflect.setPrototypeOf(t, target)
		};
	},
	deepChain(levels) {
		self.chain0 = {};
		let current = self.chain0;
		for (let index = 1; index <= levels; index++) {
			self[`chain${index}`] = current;
			current = self[`chain${index}`];
		}
		return levels;
	}
};
