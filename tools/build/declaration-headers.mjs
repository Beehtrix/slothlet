/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tools/build/declaration-headers.mjs
 *	@Date: 2026-12-15T05:05:17-08:00 (1797339917)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-15T05:07:27-08:00 (1797340047)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Stamp and check the file headers of the shipped type declarations (#1007).
 * @module @cldmv/slothlet/tools/build/declaration-headers
 * @internal
 * @description
 * The published declarations are generated: `build:typestubs` writes the consumer-facing stubs
 * under `types/stub/`, and `build:subpackages` carves `@cldmv/slothlet-types` under
 * `dist-packages/slothlet-types/`. Neither carried headers, so the packages shipped bare — and
 * the few declarations tsc copies a source header into name the `.mjs` source and the wrong
 * package. This module runs fix-headers over each staged tree (so `@Filename` and `@Project`
 * match the layout the package ships in) and checks the result, failing the build when a shipped
 * declaration has no header or the wrong `@Filename` / `@Project`.
 *
 * The headers must say what the SHIPPED path is, per package:
 *
 * - `@cldmv/slothlet-types` (staged at `dist-packages/slothlet-types/`): `@Project` is
 *   `@cldmv/slothlet-types` and `@Filename` is the path inside the package
 *   (`lib/runtime/runtime.d.mts`, `index.d.mts`).
 * - `@cldmv/slothlet` core stubs (staged at `types/stub/`): `@Project` is `@cldmv/slothlet` and
 *   `@Filename` carries the `types/stub/` prefix.
 *
 * The stamp pass is fix-headers itself, so the headers it writes follow the repo's
 * `.configs/fix-headers.json` (identity, copyright, layout) and only the project/filename values
 * are pinned per tree. The check pass is a direct field comparison, so a build fails on exactly
 * what the issue demands regardless of fix-headers' own edit detection.
 *
 * @example
 * // end of build:typestubs (stubs) / build:subpackages (the types package):
 * await stampDeclarationTrees({ projectRoot, configFile, trees: [{ dir: stubDir, project: "@cldmv/slothlet" }] });
 * checkDeclarationTrees({ projectRoot, trees: [{ dir: stubDir, project: "@cldmv/slothlet", filenamePrefix: "types/stub" }] });
 */

import fs from "node:fs";
import path from "node:path";
import { fixHeaders } from "@cldmv/fix-headers";

/**
 * One staged tree of shipped declarations.
 * @typedef {Object} DeclarationTree
 * @property {string} dir - Absolute path of the staged tree (`dist-packages/slothlet-types`, `types/stub`).
 * @property {string} project - The `@Project` value every declaration in the tree must carry.
 * @property {string} [filenamePrefix] - Path prefix `@Filename` carries on top of the path inside
 *   the tree; empty for a package staged at its own root, `types/stub` for the core stubs.
 * @internal
 */

/**
 * Collect the `.d.mts` files of a staged tree, relative paths, POSIX separators.
 * @internal
 * @param {string} dir - The tree's root directory.
 * @returns {string[]} Relative declaration paths, in sorted order.
 */
function declarationPaths(dir) {
	const out = [];
	const walk = (current) => {
		for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
			const full = path.join(current, entry.name);
			if (entry.isDirectory()) {
				walk(full);
				continue;
			}
			if (entry.isFile() && entry.name.endsWith(".d.mts")) out.push(path.relative(dir, full));
		}
	};
	walk(dir);
	return out.sort();
}

/**
 * Read a header field's value out of a file's header block, in the format fix-headers writes
 * (tab-indented `@Tag: value` lines).
 * @internal
 * @param {string} text - The file text.
 * @param {string} tag - The field tag, e.g. `@Project`.
 * @returns {string|undefined} The field's value, or undefined when the tag is absent.
 */
function headerField(text, tag) {
	const line = text.split("\n").find((l) => l.includes(`\t${tag}:`));
	return line === undefined ? undefined : line.split(`${tag}:`)[1].trim();
}

/**
 * Stamp the file headers of staged declaration trees with fix-headers. Runs once per tree, with
 * the tree's `@Project` pinned so the staged package's own manifest layout cannot drift it.
 * Files whose headers are already current are left untouched, so a re-run over an unchanged tree
 * stamps nothing.
 * @internal
 * @param {Object} options - The run options.
 * @param {string} options.projectRoot - The repo root: fix-headers' working directory.
 * @param {string} options.configFile - The fix-headers config file (`.configs/fix-headers.json`).
 * @param {DeclarationTree[]} options.trees - The staged trees to stamp.
 * @returns {Promise<{ stamped: number }>} How many files got a new or changed header.
 */
export async function stampDeclarationTrees({ projectRoot, configFile, trees }) {
	let stamped = 0;
	for (const tree of trees) {
		const result = await fixHeaders({
			cwd: projectRoot,
			configFile,
			input: [tree.dir],
			projectName: tree.project
		});
		stamped += result.filesUpdated;
	}
	return { stamped };
}

/**
 * Check the file headers of staged declaration trees, failing the build when a shipped
 * declaration has no header or the wrong `@Filename` / `@Project`.
 * @internal
 * @param {Object} options - The check options.
 * @param {string} options.projectRoot - The repo root, for relative paths in the error message.
 * @param {DeclarationTree[]} options.trees - The staged trees to check.
 * @returns {void}
 * @throws {Error} One violation per offending declaration, named by its path in the tree.
 */
export function checkDeclarationTrees({ projectRoot, trees }) {
	const violations = [];
	for (const tree of trees) {
		for (const rel of declarationPaths(tree.dir)) {
			const text = fs.readFileSync(path.join(tree.dir, rel), "utf8");
			const expected = tree.filenamePrefix ? `${tree.filenamePrefix}/${rel.split(path.sep).join("/")}` : rel.split(path.sep).join("/");
			const project = headerField(text, "@Project");
			const filename = headerField(text, "@Filename");
			if (project === undefined && filename === undefined) {
				violations.push(`${rel}: no header`);
				continue;
			}
			if (project !== tree.project || filename !== expected) {
				violations.push(`${rel}: @Project: ${project ?? "(none)"} / @Filename: ${filename ?? "(none)"} — expected @Project: ${tree.project} / @Filename: ${expected}`);
			}
		}
	}
	if (violations.length) {
		throw new Error(
			`shipped declaration headers are wrong (run the build's declaration header pass):\n  ` +
				violations.join("\n  ") +
				`\n  (under ${trees.map((t) => path.relative(projectRoot, t.dir)).join(", ")})`
		);
	}
}
