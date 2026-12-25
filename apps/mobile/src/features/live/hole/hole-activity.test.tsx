import type { HoleActivityProps } from "./hole-activity";

// Babel turns the "widget" function into its source text, which the widget
// extension evaluates with the SwiftUI names as globals. This does the same.
jest.mock("expo-widgets", () => ({
	createLiveActivity: (_name: string, layout: unknown) => layout,
}));

type Node = {
	type: unknown;
	props: { modifiers?: { $type: string }[]; children?: unknown };
};

const props: HoleActivityProps = {
	hole: "Hole 9",
	holeShort: "9",
	detail: "Par 4 · SI 11 · Golfbaan Landgoed Welderen",
	par: "Par 4",
	score: "+3",
	front: "297",
	center: "306",
	back: "314",
	unit: "m",
	frontLabel: "Voor",
	centerLabel: "Midden",
	backLabel: "Achter",
};

function layout(input = props): Record<string, Node> {
	const source: string = require("./hole-activity").default;
	const { jsx, jsxs } = require("react/jsx-runtime");
	const scope: Record<string, unknown> = {
		...require("@expo/ui/swift-ui"),
		...require("@expo/ui/swift-ui/modifiers"),
		_jsx: jsx,
		_jsxs: jsxs,
	};
	const names = Object.keys(scope).filter((name) =>
		/^[A-Za-z_]\w*$/.test(name),
	);
	const build = new Function(...names, `return (${source});`);
	return build(...names.map((name) => scope[name]))(input, {});
}

/** The modifier names of the text that shows `text`. */
function modifiersOf(node: unknown, text: string): string[] | undefined {
	if (Array.isArray(node)) {
		for (const child of node) {
			const found = modifiersOf(child, text);
			if (found) return found;
		}
		return undefined;
	}
	if (!node || typeof node !== "object") return undefined;
	const { children, modifiers } = (node as Node).props;
	if (children === text) return (modifiers ?? []).map((m) => m.$type);
	return modifiersOf(children, text);
}

// Without both, a long course name squeezes a label onto a second line
// (APP-1427); `lineLimit` alone would cut it off instead.
it.each([
	["banner", ["Voor", "297", "Midden", "306", "Achter", "314"]],
	["expandedBottom", ["Voor", "297", "Achter", "314"]],
])("keeps every label and distance of %s whole on one line", (slot, texts) => {
	const tree = layout()[slot];
	for (const text of texts) {
		expect([text, modifiersOf(tree, text)]).toEqual([
			text,
			expect.arrayContaining(["lineLimit", "fixedSize"]),
		]);
	}
});

it("lets the course name give way on the Lock Screen", () => {
	const modifiers = modifiersOf(layout().banner, props.detail);
	expect(modifiers).toContain("lineLimit");
	expect(modifiers).not.toContain("fixedSize");
});

it.each(["banner", "bannerSmall"])(
	"keeps the measured centre and speaks the adjustment on %s",
	(slot) => {
		const tree = layout({ ...props, playsLike: "speelt 322" })[slot];
		expect(modifiersOf(tree, "306")).toContain("fixedSize");
		expect(modifiersOf(tree, "speelt 322")).toContain("accessibilityLabel");
		expect(modifiersOf(layout()[slot], "speelt 322")).toBeUndefined();
	},
);
