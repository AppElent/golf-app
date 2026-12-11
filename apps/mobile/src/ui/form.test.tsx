import { fireEvent, render, screen } from "@testing-library/react-native";
import { useState } from "react";
import {
	Platform,
	StyleSheet,
	type TextStyle,
	type ViewStyle,
} from "react-native";
import { setupNl } from "../i18n/messages/start";
import { AppearanceProvider } from "../theme";
import {
	FormInlineTextRow,
	FormScreen,
	FormSegmentedRow,
	FormSwitchRow,
} from "./form";

const mockWindow = { width: 375, height: 667, scale: 2, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
	__esModule: true,
	default: () => mockWindow,
}));
jest.mock("react-native-safe-area-context", () => ({
	useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
afterEach(() => {
	mockWindow.fontScale = 1;
});

const DEFAULT = 1;
/** Large enough for a menu, not yet for a stacked row. */
const LARGER = 1.235;
/** `fontScale` at the largest text size that is not an accessibility size. */
const LARGEST_NORMAL = 1.353;
/** `fontScale` at the first accessibility text size. */
const FIRST_ACCESSIBILITY = 1.786;
/** `fontScale` at the largest accessibility text size. */
const LARGEST = 3.57;

/** A rendered view: React Native's own, or a SwiftUI one from Expo UI. */
type Node = {
	type: string;
	props: {
		style?: ViewStyle;
		accessible?: boolean;
		text?: string;
		alignment?: string;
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

it("centres the segments in a container taller than they are", async () => {
	const { row } = await renderRow(DEFAULT);
	const host = nodesOf(row()).find((n) => n.props.alignment);
	// SwiftUI's `leading` is the vertical middle of the leading edge. Expo UI's
	// own default, `topLeading`, leaves all spare height below the segments.
	expect(host?.props.alignment).toBe("leading");
	expect(host && pickerStyles(host)).toEqual(["segmented"]);
	expect(StyleSheet.flatten(host?.props.style)?.minHeight).toBe(44);
});

it("keeps a menu beside the label just above the default text size", async () => {
	const { row } = await renderRow(LARGER);
	expect(direction(row())).toBe("row");
	expect(textsOf(row()).slice(0, 2)).toEqual([LABEL, "Nederlands"]);
});

it.each([DEFAULT, LARGER])(
	"gives VoiceOver a label as tall as the row at font scale %s",
	async (fontScale) => {
		const { row } = await renderRow(fontScale);
		// VoiceOver goes by position, so a label that starts lower than the choices
		// beside it is read after them.
		const label = row().children?.[0] as Node;
		expect(textsOf(label)).toEqual([LABEL]);
		expect(label.props.accessible).toBe(true);
		expect(StyleSheet.flatten(label.props.style)).toMatchObject({
			alignSelf: "stretch",
			justifyContent: "center",
		});
	},
);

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

/** A handicap field that holds its own draft, like the player sheet. */
function Handicap() {
	const [value, setValue] = useState("11.5");
	return (
		<AppearanceProvider>
			<FormInlineTextRow
				label="Handicap"
				value={value}
				onChangeText={setValue}
			/>
		</AppearanceProvider>
	);
}

describe("a text field row", () => {
	const row = () => screen.toJSON() as unknown as Node;
	const field = () => screen.getByLabelText("Handicap");
	const fieldStyle = () => StyleSheet.flatten(field().props.style as TextStyle);

	it("keeps the value at the trailing edge at the default text size", async () => {
		mockWindow.fontScale = DEFAULT;
		await render(<Handicap />);
		expect(direction(row())).toBe("row");
		expect(fieldStyle()).toMatchObject({ flex: 1, textAlign: "right" });
	});

	it("gives the value the full width under its label at the largest text size", async () => {
		mockWindow.fontScale = LARGEST;
		await render(<Handicap />);
		expect(direction(row())).toBe("column");
		expect(textsOf(row())[0]).toBe("Handicap");
		expect(fieldStyle()?.flex).toBeUndefined();
		expect(fieldStyle()?.textAlign).toBeUndefined();
		expect(field().props.value).toBe("11.5");
	});

	it("keeps the typed value and the same field when the text size changes", async () => {
		mockWindow.fontScale = DEFAULT;
		const view = await render(<Handicap />);
		await fireEvent.changeText(field(), "+2.4");
		const before = field();

		mockWindow.fontScale = LARGEST;
		await view.rerender(<Handicap />);
		expect(direction(row())).toBe("column");
		expect(field().props.value).toBe("+2.4");
		expect(field()).toBe(before);

		mockWindow.fontScale = DEFAULT;
		await view.rerender(<Handicap />);
		expect(direction(row())).toBe("row");
		expect(field().props.value).toBe("+2.4");
	});
});

describe("a switch row", () => {
	const onValueChange = jest.fn();
	const carryOver = (value = true) => (
		<AppearanceProvider>
			<FormSwitchRow
				label={setupNl.carryOver}
				value={value}
				onValueChange={onValueChange}
			/>
		</AppearanceProvider>
	);
	const row = () => screen.toJSON() as unknown as Node;
	const switchAlign = () =>
		StyleSheet.flatten(screen.getByRole("switch").props.style).alignSelf;

	it.each([DEFAULT, LARGER])(
		"centres the switch beside its label at font scale %s",
		async (fontScale) => {
			mockWindow.fontScale = fontScale;
			await render(carryOver());
			expect(direction(row())).toBe("row");
			// Without the soft hyphen, which shifts the letters after it a little.
			const label = screen.getByText("Doorschuiven bij gelijkspel");
			expect(StyleSheet.flatten(label.props.style)).toMatchObject({ flex: 1 });
			expect(switchAlign()).toBe("center");
		},
	);

	it("puts the switch under its label, at the leading edge, at the largest text size", async () => {
		mockWindow.fontScale = LARGEST;
		await render(carryOver());
		expect(direction(row())).toBe("column");
		expect(switchAlign()).toBe("flex-start");
		expect(
			StyleSheet.flatten(screen.getByText(setupNl.carryOver).props.style).flex,
		).toBeUndefined();

		await fireEvent(screen.getByRole("switch"), "valueChange", false);
		expect(onValueChange).toHaveBeenCalledWith(false);
	});

	it("follows the text size while the row is on screen", async () => {
		mockWindow.fontScale = DEFAULT;
		const view = await render(carryOver());
		mockWindow.fontScale = LARGEST;
		await view.rerender(carryOver(false));
		expect(direction(row())).toBe("column");
		expect(screen.getByRole("switch").props.value).toBe(false);
	});

	it("lets iOS hyphenate the long Dutch word, and never reads the hyphen out", async () => {
		expect(setupNl.carryOver).toContain("\u00AD");
		await render(carryOver());
		expect(
			screen.getAllByLabelText("Doorschuiven bij gelijkspel"),
		).toHaveLength(2);
		expect(screen.getByRole("switch").props.accessibilityLabel).toBe(
			"Doorschuiven bij gelijkspel",
		);
	});
});

describe("a form screen with a primary action", () => {
	const onPress = jest.fn();
	const form = (avoidKeyboard = true) => (
		<AppearanceProvider>
			<FormScreen
				avoidKeyboard={avoidKeyboard}
				primaryAction={{ label: "Start", onPress }}
			>
				<Handicap />
			</FormScreen>
		</AppearanceProvider>
	);
	const scrollTexts = () => {
		const scroll = nodesOf(screen.toJSON() as unknown as Node).find(
			(n) => n.type === "RCTScrollView",
		);
		return textsOf(scroll as Node);
	};
	const allTexts = () => textsOf(screen.toJSON() as unknown as Node);

	afterEach(() => {
		jest.restoreAllMocks();
		onPress.mockClear();
	});

	it.each([DEFAULT, LARGEST_NORMAL])(
		"keeps the action fixed below the form at font scale %s",
		async (fontScale) => {
			mockWindow.fontScale = fontScale;
			await render(form());
			expect(scrollTexts()).toEqual(["Handicap"]);
			expect(allTexts()).toEqual(["Handicap", "Start"]);
		},
	);

	it.each([
		[FIRST_ACCESSIBILITY, true],
		[LARGEST, true],
		[FIRST_ACCESSIBILITY, false],
	])(
		"scrolls the action as the last item at font scale %s (avoidKeyboard %s)",
		async (fontScale, avoidKeyboard) => {
			mockWindow.fontScale = fontScale;
			await render(form(avoidKeyboard));
			expect(scrollTexts()).toEqual(["Handicap", "Start"]);
			// Only there: nothing stays fixed below the form.
			expect(allTexts()).toEqual(["Handicap", "Start"]);

			await fireEvent.press(screen.getByRole("button", { name: "Start" }));
			expect(onPress).toHaveBeenCalledTimes(1);
		},
	);

	it("keeps what was filled in when the text size changes", async () => {
		const field = () => screen.getByLabelText("Handicap");
		const view = await render(form());
		await fireEvent.changeText(field(), "+2.4");
		const before = field();

		mockWindow.fontScale = FIRST_ACCESSIBILITY;
		await view.rerender(form());
		expect(scrollTexts()).toEqual(["Handicap", "Start"]);
		expect(field()).toBe(before);
		expect(field().props.value).toBe("+2.4");

		mockWindow.fontScale = DEFAULT;
		await view.rerender(form());
		expect(scrollTexts()).toEqual(["Handicap"]);
		expect(field()).toBe(before);
		expect(field().props.value).toBe("+2.4");
	});

	it("keeps the action fixed on Android at every text size", async () => {
		jest.replaceProperty(Platform, "OS", "android");
		mockWindow.fontScale = LARGEST;
		await render(form());
		expect(scrollTexts()).toEqual(["Handicap"]);
		expect(allTexts()).toEqual(["Handicap", "Start"]);
	});
});
