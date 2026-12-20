/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1639_resumed_call_run_callback/r/r.mjs
 *	@Date: 2026-12-19T11:51:39-08:00 (1797709899)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T09:31:08-08:00 (1797787868)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/** Fixture for #1639: one leaf still pending while a plain same-file call of a resumed leaf opens a run. */
const code = (f) => {
	try {
		return Promise.resolve(f()).catch((e) => e?.code ?? String(e?.message ?? e));
	} catch (e) {
		return Promise.resolve(e?.code ?? String(e?.message ?? e));
	}
};

/** A leaf that is still pending while the run's callback makes its calls. */
export const slow = async () => {
	for (let i = 0; i < 8; i++) await null;
	return 1;
};

/** A leaf that resumes and makes a plain same-file call: that call opens the run for it. */
export const relay = (place = "partial") =>
	(async () => {
		await null;
		return third(place);
	})();

/** A leaf that hands its own async job to `q.hand`: the job resumes inside the handed call and opens the run. */
export const handoff = (place = "partial") => {
	const job = async () => {
		await null;
		return third(place);
	};
	return self.q.hand(job);
};

/** A third export of the same file, which the resumed leaf calls to open the run. */
export const third = (place = "partial") => {
	const fn = () => Promise.all([code(() => self.a.l5()), code(() => self.b.other())]);
	if (place === "run") return self.slothlet.context.run({}, fn);
	return self.slothlet.context.scope({ context: {}, fn, isolation: place });
};
