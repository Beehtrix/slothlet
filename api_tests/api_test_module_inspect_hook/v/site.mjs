import util from "node:util";

class Hidden {
	#secret = "s";
	label = "shown";
	[util.inspect.custom]() {
		return `hidden ${this.#secret}`;
	}
}

export const url = new URL("https://example.com/x");
export const headers = new Headers({ a: "b" });
export const hidden = new Hidden();
