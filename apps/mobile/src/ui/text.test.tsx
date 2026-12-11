import { fireEvent, render, screen } from "@testing-library/react-native";
import { type ReactNode, useState } from "react";
import { Platform, View } from "react-native";
import { AppearanceProvider } from "../theme";
import { FormInlineTextRow } from "./form";
import { AppText } from "./text";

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
	jest.restoreAllMocks();
});

/** `fontScale` at xxxLarge, the first accessibility size and extra large. */
const SIZES = [1.353, 1.786, 1.118];

// One element for the whole test, like a screen: it is not rendered again when
// the provider is, so only the text size can reach the text.
const inApp = (content: ReactNode) => (
	<AppearanceProvider>{content}</AppearanceProvider>
);

function NameForm() {
	const [name, setName] = useState("");
	return (
		<View testID="list">
			<FormInlineTextRow label="Name" value={name} onChangeText={setName} />
		</View>
	);
}

describe("a text size change with the screen open (APP-1525)", () => {
	// On iOS the text of an open screen only takes the new size when it is drawn
	// again. Jest does not measure text, so this checks that it is a new text.
	it("draws the text again at every size, and back at the default", async () => {
		const content = <AppText>Strokes per hole</AppText>;
		const { rerender } = await render(inApp(content));
		let before = screen.getByText("Strokes per hole");
		await rerender(inApp(content));
		expect(screen.getByText("Strokes per hole")).toBe(before);

		for (const fontScale of [...SIZES, 1]) {
			mockWindow.fontScale = fontScale;
			await rerender(inApp(content));
			const after = screen.getByText("Strokes per hole");
			expect(after).not.toBe(before);
			before = after;
		}
	});

	it("leaves the fields and the views around the text alone", async () => {
		const content = <NameForm />;
		const { rerender } = await render(inApp(content));
		await fireEvent.changeText(screen.getByLabelText("Name"), "Piet");
		const field = screen.getByLabelText("Name");
		const list = screen.getByTestId("list");

		for (const fontScale of [...SIZES, 1]) {
			mockWindow.fontScale = fontScale;
			await rerender(inApp(content));
			// The same native field, so it keeps the keyboard.
			expect(screen.getByLabelText("Name")).toBe(field);
			expect(screen.getByDisplayValue("Piet")).toBe(field);
			expect(screen.getByTestId("list")).toBe(list);
		}
	});

	it("does not draw the text again on Android, which measures it itself", async () => {
		jest.replaceProperty(Platform, "OS", "android");
		const content = <AppText>Strokes per hole</AppText>;
		const { rerender } = await render(inApp(content));
		const before = screen.getByText("Strokes per hole");
		mockWindow.fontScale = SIZES[0];
		await rerender(inApp(content));
		expect(screen.getByText("Strokes per hole")).toBe(before);
	});
});
