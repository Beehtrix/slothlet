/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/structure-close.mjs
 *	@Date: 2026-12-11T21:07:37-08:00 (1797052057)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T21:55:01-08:00 (1797227701)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Refusals of changes to api structure: a closing of the api root or one of its nodes is refused unless the
 * instance may close it (the creation option `api.mutations.freeze`); the data and functions a module exports stay
 * closable either way, and `api.slothlet` closes as on any object.
 * @module @cldmv/slothlet/helpers/structure-close
 * @internal
 */
import { SlothletError } from "#errors";
import { t } from "#i18n";
import { util } from "#helpers/platform";
import { isCompositionLayer, layerHeldKeys } from "#helpers/composition";
import { ArrayMethods, Arrays, Objects, Reflect, String, WeakSet, WeakSetMethods } from "#helpers/intrinsics";

/**
 * The instances that may close api structure (the creation option `api.mutations.freeze`). One writer, {@link allowStructureClose},
 * and one reader, {@link refuseStructureClose}: the decision is not read from `slothlet.config` when a closing happens, because
 * that object is replaced on every reload, and nothing a module can reach holds it.
 * @type {WeakSet<object>}
 * @private
 */
const MAY_CLOSE = new WeakSet();

/**
 * Record that an instance may close api structure. Called once, when the instance is created with the option on.
 * @param {object} slothlet - The instance.
 * @returns {void}
 * @package
 */
export function allowStructureClose(slothlet) {
	WeakSetMethods.add(MAY_CLOSE, slothlet);
}

/**
 * Whether an instance refuses closing its structure.
 * @param {object} slothlet - The instance.
 * @returns {boolean} False only for an instance created with the option on.
 * @package
 */
export function refusesStructureClose(slothlet) {
	return !WeakSetMethods.has(MAY_CLOSE, slothlet);
}

/**
 * Throw API_STRUCTURE_CLOSE_REFUSED for the instance's structure, unless the instance may close it (the creation option):
 * then it returns, and the caller goes on with the code the closing met before the refusal existed.
 * @param {object} slothlet - The instance the node belongs to.
 * @param {string} where - What was being closed, as the i18n key that names it (`STRUCTURE_CLOSE_WHERE_*`).
 * @param {string|string[]} path - Its api path.
 * @returns {void}
 * @throws {SlothletError} API_STRUCTURE_CLOSE_REFUSED
 */
export function refuseStructureClose(slothlet, where, path) {
	if (WeakSetMethods.has(MAY_CLOSE, slothlet)) return;
	refuseNamespaceClose(where, path);
}

/**
 * Throw API_STRUCTURE_CLOSE_REFUSED for a closing of api structure, naming the path the closing was at: the thrower behind
 * {@link refuseStructureClose}, and the one every refusal of this kind goes through. (The name is from the framework
 * namespace refusal this helper once carried; the namespace closes as on any object now.)
 * @param {string} where - What was being closed, as the i18n key that names it (`STRUCTURE_CLOSE_WHERE_*`); the key is
 *   translated for the message, so every language names the kind in its own words.
 * @param {string|string[]} path - Its api path.
 * @returns {never}
 * @throws {SlothletError} API_STRUCTURE_CLOSE_REFUSED
 */
export function refuseNamespaceClose(where, path) {
	const shown = Arrays.isArray(path) ? ArrayMethods.join(path, ".") : String(path ?? "");
	throw new SlothletError("API_STRUCTURE_CLOSE_REFUSED", { where: t(where), path: shown === "" ? "(root)" : shown });
}

/**
 * Whether a definition fixes the member it makes: `configurable: false`, or a new member whose descriptor leaves
 * `configurable` out (the language then makes it non-configurable).
 * @param {object} holder - What holds the member now (to tell a new member from an existing one).
 * @param {string|symbol} prop - The member.
 * @param {object} descriptor - The descriptor as the trap receives it.
 * @returns {boolean}
 */
export function isFixedDefinition(holder, prop, descriptor) {
	if (descriptor.configurable === false) return true;
	if ("configurable" in descriptor) return false;
	return Reflect.getOwnPropertyDescriptor(holder, prop) === undefined;
}

/**
 * Whether a function node holds a member that is not one of the function's own: a node composed from another file or
 * folder. A member of the function's own value — a static member, or a member of one — comes from the function's own
 * file and extends the function's own export path: a default export's members sit under `default`, a named export's
 * under its own name. A node from another file is composed, whatever its path names.
 * @param {object} wrapper - The node's wrapper.
 * @param {Function} [resolveWrapper] - Turns a node into its wrapper.
 * @returns {boolean}
 */
function holdsOtherValues(wrapper, resolveWrapper) {
	if (typeof resolveWrapper !== "function") return false;
	const own = wrapper.____slothletInternal?.exportPath;
	const ownFile = wrapper.____slothletInternal?.filePath;
	let keys;
	try {
		keys = Reflect.ownKeys(wrapper);
	} catch {
		return false;
	}
	for (let index = 0; index < keys.length; index++) {
		if (typeof keys[index] !== "string") continue;
		let descriptor;
		try {
			descriptor = Reflect.getOwnPropertyDescriptor(wrapper, keys[index]);
		} catch {
			continue;
		}
		if (descriptor === undefined || !("value" in descriptor)) continue;
		const child = resolveWrapper(descriptor.value);
		if (child === null || child === undefined) continue;
		const internal = child.____slothletInternal;
		const path = internal?.exportPath;
		// A member of the function's own value comes from the function's own file: its export path extends the
		// function's own, and its file is the function's. A node from another file is composed, whatever its path.
		const isOwn =
			Arrays.isArray(path) &&
			internal?.filePath === ownFile &&
			(Arrays.isArray(own)
				? path.length > own.length && ArrayMethods.every(own, (segment, position) => path[position] === segment)
				: path[0] === "default" && path.length > 1);
		if (!isOwn) return true;
	}
	return false;
}

/**
 * Whether a node is api structure (a composed namespace, or a node not loaded yet) rather than data.
 * A function or class that is the node's only value is data; a callable folder (something composed onto the function) is structure.
 * @param {object} wrapper - The node's wrapper.
 * @param {Function} moduleObjectOf - nodes.mjs moduleObjectOf.
 * @param {Function} [isDataMemberNode] - values.mjs isDataMemberNode.
 * @param {Function} [resolveWrapper] - Turns a node reached through the wrapper into its wrapper (null when it is none).
 * @returns {boolean}
 */
export function isStructureWrapper(wrapper, moduleObjectOf, isDataMemberNode, resolveWrapper) {
	const internal = wrapper.____slothletInternal;
	const impl = internal.impl;
	if (internal.mode === "lazy" && !internal.state?.materialized) return true;
	// A function is data when the node is that function alone; a folder that can also be called (a function default
	// with named exports, other files or folders composed onto it) is composed of more than one value: structure.
	if (typeof impl === "function")
		return (isCompositionLayer(impl) && layerHeldKeys(impl).length > 0) || holdsOtherValues(wrapper, resolveWrapper);
	if (impl === null || impl === undefined) return true;
	if (typeof impl !== "object") return false;
	// A value assigned to the api (`api.o = { … }`) is not built from a file: it is data.
	if (internal.filePath === null || internal.filePath === undefined) return false;
	if (typeof isDataMemberNode === "function" && isDataMemberNode(wrapper)) return false;
	if (moduleObjectOf(wrapper) !== null) return false;
	if (Arrays.isArray(impl) || util.types.isProxy(impl)) return false;
	const proto = Objects.getPrototypeOf(impl);
	if (proto !== Objects.getPrototypeOf({}) && proto !== null) return false;
	return true;
}
