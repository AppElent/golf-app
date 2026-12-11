import type { HoleGeometry } from "@fairway/core/hole-view";
import { render, screen } from "@testing-library/react-native";
import { StyleSheet, type ViewStyle } from "react-native";
import { AppearanceProvider } from "../../../theme";
import { HoleSatelliteOverlays } from "./hole-satellite-overlays";

const mockWindow = { width: 375, height: 667, scale: 2, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
	__esModule: true,
	default: () => mockWindow,
}));
jest.mock("react-native-maps", () => {
	const { View } = jest.requireActual("react-native");
	return { Marker: View, Polygon: View, Polyline: View };
});
afterEach(() => {
	mockWindow.fontScale = 1;
});

/** `fontScale` at xxxLarge, the first and the largest accessibility size. */
const SIZES = [1.353, 1.786, 3.571];
/** "10" in the system font at weight 800, per point of font size (measured). */
const TEN = { width: 1.275, line: 1.18 };

const tee = { lat: 51.6168, lng: 4.87 };
const green = { lat: 51.6195, lng: 4.87 };
const geometry: HoleGeometry = {
	holeLine: [tee, green],
	tees: [],
	fairways: [],
	greens: [],
	bunkers: [],
	water: [],
};
const shots = Array.from({ length: 10 }, (_, i) => ({
	lat: tee.lat + i * 0.0002,
	lng: tee.lng,
}));

/** The sizes a view or text is drawn with. */
const sizes = (node: { props: { style?: unknown } } | null) =>
	StyleSheet.flatten(node?.props.style as ViewStyle) as Record<
		"width" | "height" | "borderWidth" | "fontSize",
		number
	>;

// One element for the whole test, like a screen: only the text size can reach
// the numbers.
const content = (
	<AppearanceProvider>
		<HoleSatelliteOverlays
			geometry={geometry}
			green={green}
			player={shots[9]}
			start={{ kind: "player", accuracyMeters: null }}
			shots={shots}
			dimmed={false}
		/>
	</AppearanceProvider>
);

describe("the shot numbers on the map (APP-1529)", () => {
	it.each([1, ...SIZES])("fit their circle at text size %s", async (size) => {
		await render(content);
		for (let shot = 1; shot <= 10; shot++) {
			const number = screen.getByText(String(shot));
			const { fontSize } = sizes(number);
			const cap =
				number.props.maxFontSizeMultiplier ?? Number.POSITIVE_INFINITY;
			const drawn = fontSize * Math.min(size, cap);
			const circle = sizes(number.parent);
			const room = circle.width - 2 * circle.borderWidth;
			expect(circle.height).toBe(circle.width);
			expect(drawn * TEN.width).toBeLessThanOrEqual(room);
			expect(drawn * TEN.line).toBeLessThanOrEqual(room);
		}
	});

	// The map draws markers at one height in any order, and the first shot is
	// marked on a tee dot.
	it("are drawn above the tee dots", async () => {
		await render(content);
		for (let shot = 1; shot <= 10; shot++) {
			const marker = screen.getByText(String(shot)).parent?.parent;
			expect(marker?.props.zIndex).toBeGreaterThan(0);
		}
	});

	// Why a new text: see `AppText`.
	it("are drawn again when the text size changes with Play open", async () => {
		const { rerender } = await render(content);
		const before = screen.getByText("10");
		mockWindow.fontScale = SIZES[1];
		await rerender(
			<AppearanceProvider>{content.props.children}</AppearanceProvider>,
		);
		expect(screen.getByText("10")).not.toBe(before);
	});
});
