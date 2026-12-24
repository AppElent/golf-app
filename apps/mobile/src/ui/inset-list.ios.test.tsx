import { render } from "@testing-library/react-native";
import { Text } from "react-native";
import { AppearanceProvider, SECTION_FOOTER_INK } from "../theme";
import { lightColors } from "../theme/tokens";
import { InsetList, InsetRow } from "./inset-list.ios";
import type { InsetRowProps } from "./inset-list.shared";

const mockWindow = { width: 375, height: 667, scale: 2, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
	__esModule: true,
	default: () => mockWindow,
}));
afterEach(() => {
	mockWindow.fontScale = 1;
});

/** `fontScale` one step below the default text size. */
const SMALL = 0.941;
const DEFAULT = 1;
/** `fontScale` at xxLarge: above the default, below `STACK_FONT_SCALE`. */
const XX_LARGE = 1.235;
/** `fontScale` at the largest accessibility text size. */
const LARGEST = 3.57;

/** A SwiftUI view as Expo UI hands it to the native side. */
type View = {
	props: {
		text?: string;
		modifiers?: { $type: string; label?: string }[];
	};
	children: (View | string)[] | null;
};

const TITLE = "Fairways geraakt";
const SECONDARY = "129 van 280 · Gemist: 60% links · 40% rechts";
const VALUE = "46%";

async function renderRow(
	fontScale: number,
	props: Partial<InsetRowProps> = {},
): Promise<View> {
	mockWindow.fontScale = fontScale;
	const view = await render(
		<AppearanceProvider>
			<InsetRow title={TITLE} secondary={SECONDARY} value={VALUE} {...props} />
		</AppearanceProvider>,
	);
	return view.toJSON() as unknown as View;
}

const childrenOf = (view: View) =>
	(view.children ?? []).filter((c): c is View => typeof c !== "string");
const textsOf = (view: View) => childrenOf(view).map((c) => c.props.text);

/** The column of texts: the child that holds the title. */
function columnOf(row: View): View {
	const column = childrenOf(row).find((c) => textsOf(c).includes(TITLE));
	if (!column) throw new Error("no text column");
	return column;
}

/** The texts of the column that end in "…" when they run out of lines. */
const limitedTexts = (row: View) =>
	childrenOf(columnOf(row))
		.filter((c) => c.props.modifiers?.some((m) => m.$type === "lineLimit"))
		.map((c) => c.props.text);

/** Every spoken label in the row. */
function labelsOf(view: View): (string | undefined)[] {
	return [
		...(view.props.modifiers ?? [])
			.filter((m) => m.$type === "accessibilityLabel")
			.map((m) => m.label),
		...childrenOf(view).flatMap(labelsOf),
	];
}

it.each([SMALL, DEFAULT])(
	"keeps the value beside two-line text at font scale %s",
	async (fontScale) => {
		const row = await renderRow(fontScale);
		expect(textsOf(columnOf(row))).toEqual([TITLE, SECONDARY]);
		expect(textsOf(row)).toContain(VALUE);
		expect(limitedTexts(row)).toEqual([TITLE, SECONDARY]);
	},
);

it("keeps the value beside text without a line limit at xxLarge", async () => {
	const row = await renderRow(XX_LARGE);
	expect(textsOf(columnOf(row))).toEqual([TITLE, SECONDARY]);
	expect(textsOf(row)).toContain(VALUE);
	expect(limitedTexts(row)).toEqual([]);
});

it("puts the value under text without a line limit at the largest size", async () => {
	const row = await renderRow(LARGEST);
	expect(textsOf(columnOf(row))).toEqual([TITLE, SECONDARY, VALUE]);
	expect(textsOf(row)).not.toContain(VALUE);
	expect(limitedTexts(row)).toEqual([]);
});

it.each([DEFAULT, XX_LARGE, LARGEST])(
	"keeps a control beside the text at font scale %s",
	async (fontScale) => {
		const row = await renderRow(fontScale, {
			value: undefined,
			trailing: <Text>switch</Text>,
		});
		expect(textsOf(columnOf(row))).toEqual([TITLE, SECONDARY]);
		expect(JSON.stringify(columnOf(row))).not.toContain("switch");
		expect(JSON.stringify(row)).toContain("switch");
	},
);

it.each([DEFAULT, XX_LARGE, LARGEST])(
	"speaks one label per row at font scale %s",
	async (fontScale) => {
		const row = await renderRow(fontScale, { chevron: true });
		expect(labelsOf(row)).toEqual([`${TITLE}, ${SECONDARY}, ${VALUE}`]);
	},
);

it("keeps the rows in place when the list scrolls under a bar", async () => {
	const view = await render(
		<AppearanceProvider>
			<InsetList>
				<InsetRow title={TITLE} />
			</InsetList>
		</AppearanceProvider>,
	);
	expect(JSON.parse(JSON.stringify(view.toJSON()))).toMatchObject({
		children: [{ props: { ignoreSafeArea: "all" } }],
	});
});

it("draws the footer in the themed footer ink", async () => {
	const view = await render(
		<AppearanceProvider>
			<InsetList footer="Een hint onder de lijst">
				<InsetRow title={TITLE} />
			</InsetList>
		</AppearanceProvider>,
	);
	expect(JSON.parse(JSON.stringify(view.toJSON()))).toMatchObject({
		children: [
			{
				children: [
					{
						children: [
							expect.objectContaining({
								children: expect.arrayContaining([
									{
										type: expect.any(String),
										props: { name: "footer" },
										children: [
											expect.objectContaining({
												props: {
													text: "Een hint onder de lijst",
													modifiers: [
														{
															$type: "foregroundStyle",
															style: {
																type: "color",
																color: lightColors[SECTION_FOOTER_INK],
															},
														},
													],
												},
											}),
										],
									},
								]),
							}),
						],
					},
				],
			},
		],
	});
});
