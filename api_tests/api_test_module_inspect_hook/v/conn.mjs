import util from "node:util";

class Conn {
	open() {
		return "open";
	}
	[util.inspect.custom]() {
		globalThis.__moduleInspectHookRan = true;
		return "Conn, open since 9:00";
	}
}

export default new Conn();
