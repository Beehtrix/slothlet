import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";

export const probeFmt = async (path) => {
	let node = self.v;
	for (const key of path.split(".")) node = await node[key];
	return util.format("%o", node);
};
