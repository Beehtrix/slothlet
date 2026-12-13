import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";

export const probeShown = async (path, opts) => {
	let node = self.v;
	for (const key of path.split(".")) node = await node[key];
	return String(util.inspect(node, JSON.parse(opts)));
};
