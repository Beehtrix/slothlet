/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/frame-walk-forged-source-url.test.vitest.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T00:00:00-08:00 (1797667200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Evaluated code that names one of slothlet's own files in a `//# sourceURL` is read as evaluated code by
 * the frame walk, never passed over as a frame that stands for a built-in member (#1524).
 *
 * @description
 * The frame walk passes over the frames of a wrapper that stands for a built-in member: the brand-patch registry's
 * file, and the async runtime's wrapper over `AsyncResource.prototype.runInAsyncScope()`. Both are told by where the
 * frame's code was loaded from. A `//# sourceURL` names whatever the evaluating code chose, so a frame of evaluated
 * code that names either file, with the wrapper's function name, is yielded as evaluated (attributed to evaluated
 * code), the same as any other evaluated frame. A lean walk, which describes slothlet's own frames by their path alone,
 * reads such a frame as evaluated code too, not as slothlet's own.
 * @module tests/vitests/suites/context/frame-walk-forged-source-url
 */

import { describe, it, expect } from "vitest";
import "#helpers/intrinsics";
import { FRAMEWORK_DIR, runtime_captureFrames } from "#handlers/frame-placement";

/**
 * Evaluate a function named `name` whose source names `file` (below slothlet's own folder) as its `//# sourceURL`,
 * run a capture through it, and answer the frame the evaluated function ran in.
 * @param {string} name - The evaluated function's name.
 * @param {string} file - The file named, relative to slothlet's own folder.
 * @param {boolean} [lean] - Read the capture as a lean walk does, which describes slothlet's own frames by path alone.
 * @returns {object|undefined} The evaluated function's frame, as the walk yields it.
 */
function forgedFrame(name, file, lean = false) {
	const sourceURL = `file://${FRAMEWORK_DIR}/${file}`;
	const forged = (0, eval)(`(function ${name}(capture) { return capture(); })\n//# sourceURL=${sourceURL}`);
	const capture = forged(() => runtime_captureFrames(32));
	const frames = lean ? [...capture.lean()] : [...capture];
	return frames.find((frame) => frame.location === sourceURL);
}

describe("frame walk > evaluated code naming slothlet's own file", () => {
	it("a frame naming the async runtime's scope-entry file with a wrapper's prefixed name is yielded as evaluated", () => {
		const frame = forgedFrame("slothlet_asBuiltin_runInAsyncScope", "lib/handlers/context-async.mjs");
		expect(frame?.evaluated).toBe(true);
	});

	it("a frame naming the async runtime's scope-entry file with the wrapper's name is yielded as evaluated", () => {
		const frame = forgedFrame("runInAsyncScope", "lib/handlers/context-async.mjs");
		expect(frame?.evaluated).toBe(true);
	});

	it("a lean walk yields a frame naming one of slothlet's own files as evaluated, not as slothlet's own", () => {
		const frame = forgedFrame("read", "lib/handlers/context-async.mjs", true);
		expect(frame?.evaluated).toBe(true);
	});

	it("a frame naming the brand-patch registry's file is yielded as evaluated", () => {
		const frame = forgedFrame("get", "lib/helpers/builtins-registry.mjs");
		expect(frame?.evaluated).toBe(true);
	});
});
