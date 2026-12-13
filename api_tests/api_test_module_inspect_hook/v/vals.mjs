import util from "node:util";

class Hidden {
	#secret = "s";
	label = "shown";
	[util.inspect.custom]() {
		return `hidden ${this.#secret}`;
	}
}

export const plain = { a: 1, b: { c: 2 } };
export const own = new (class Own {
	x = 1;
	[util.inspect.custom]() {
		return "OWN-HOOK-TEXT";
	}
})();
