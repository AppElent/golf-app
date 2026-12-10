import { render } from "@testing-library/react-native";
import { StyleSheet, type ViewStyle } from "react-native";
import { AppearanceProvider } from "../theme";
import { FormSegmentedRow } from "./form";

const mockWindow = { width: 375, height: 667, scale: 2, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
	__esModule: true,
	default: () => mockWindow,
}));
afterEach(() => {
	mockWindow.fontScale = 1;
});

const DEFAULT = 1;
/** Large enough for a menu, not yet for a stacked row. */
const LARGER = 1.235;
/** `fontScale` at the largest accessibility text size. */
const LARGEST = 3.57;

/** A rendered view: React Native's own, or a SwiftUI one from Expo UI. */
type Node = {
	props: {
		style?: ViewStyle;
		text?: string;
		modifiers?: { $type: string; style?: string }[];
	};
	children: (Node | string)[] | null;
};

const LABEL = "Taal";
const OPTIONS = [
	{ value: "en", label: "English" },
	{ value: "nl", label: "Nederlands" },
];

const rowAt = (value: string) => (
	<AppearanceProvider>
		<FormSegmentedRow
			label={LABEL}
			options={OPTIONS}
			value={value}
			onChange={() => {}}
		/>
	</AppearanceProvider>
);

async function renderRow(fontScale: number) {
	mockWindow.fontScale = fontScale;
	const view = await render(rowAt("nl"));
	return { view, row: () => view.toJSON() as unknown as Node };
}

const direction = (row: Node) =>
	StyleSheet.flatten(row.props.style)?.flexDirection ?? "column";

const nodesOf = (node: Node): Node[] => [
	node,
	...(node.children ?? []).flatMap((c) =>
		typeof c === "string" ? [] : nodesOf(c),
	),
];

/** Every text in reading order. */
const textsOf = (node: Node): string[] => [
	...(node.props.text ? [node.props.text] : []),
	...(node.children ?? []).flatMap((c) =>
		typeof c === "string" ? [c] : textsOf(c),
	),
];

const pickerStyles = (row: Node) =>
	nodesOf(row)
		.flatMap((n) => n.props.modifiers ?? [])
		.filter((m) => m.$type === "pickerStyle")
		.map((m) => m.style);

it("keeps segments beside the label at the default text size", async () => {
	const { row } = await renderRow(DEFAULT);
	expect(direction(row())).toBe("row");
	expect(pickerStyles(row())).toEqual(["segmented"]);
	expect(textsOf(row())).toEqual([LABEL, "English", "Nederlands"]);
});

it("keeps a menu beside the label just above the default text size", async () => {
	const { row } = await renderRow(LARGER);
	expect(direction(row())).toBe("row");
	expect(textsOf(row()).slice(0, 2)).toEqual([LABEL, "Nederlands"]);
});

it("puts the chosen value under the label at the largest text size", async () => {
	const { row } = await renderRow(LARGEST);
	expect(direction(row())).toBe("column");
	// The label, the value the menu shows, then the choices inside the menu.
	expect(textsOf(row())).toEqual([
		LABEL,
		"Nederlands",
		"English",
		"Nederlands",
	]);
	// A `menu` picker cuts off a value that wraps.
	expect(pickerStyles(row())).toEqual(["inline"]);
});

it("follows the text size and the choice while the row is on screen", async () => {
	const { view, row } = await renderRow(DEFAULT);

	mockWindow.fontScale = LARGEST;
	await view.rerender(rowAt("en"));
	expect(direction(row())).toBe("column");
	expect(textsOf(row()).slice(0, 2)).toEqual([LABEL, "English"]);

	mockWindow.fontScale = DEFAULT;
	await view.rerender(rowAt("en"));
	expect(direction(row())).toBe("row");
	expect(pickerStyles(row())).toEqual(["segmented"]);
});
