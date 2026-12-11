import { act, fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { Keyboard, ScrollView, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import {
	PREFERENCE_KEYS,
	writePreference,
} from "../../../prefs/local-preference";
import { AppearanceProvider } from "../../../theme";
import { AuthInput, AuthLink, AuthScreen, AuthSubmit } from "./auth-form";

/** An iPhone SE: 375 × 667 with a 20 pt status bar. */
const SE = {
	frame: { x: 0, y: 0, width: 375, height: 667 },
	insets: { top: 20, right: 0, bottom: 0, left: 0 },
};

const authScreen = (
	title?: string,
	form: ReactNode = <Text>form</Text>,
	footer?: ReactNode,
) =>
	render(
		<SafeAreaProvider initialMetrics={SE}>
			<AppearanceProvider>
				<AuthScreen title={title} footer={footer}>
					{form}
				</AuthScreen>
			</AppearanceProvider>
		</SafeAreaProvider>,
	);

const logoSource = () => screen.getByTestId("auth-logo").props.source;

describe("AuthScreen logo (APP-1248)", () => {
	afterEach(() => writePreference(PREFERENCE_KEYS.appearance, "system"));

	it("shows the Fairway lockup, named for VoiceOver, as the sign-in heading", async () => {
		await authScreen();
		const logo = screen.getByLabelText("Fairway");
		expect(logo.props.testID).toBe("auth-logo");
		expect(logo.props.accessibilityRole).toBe("header");
		// The wordmark says "Fairway": no second title under it.
		expect(screen.queryByText("Fairway")).toBeNull();
	});

	it("keeps the screen's own title as the heading where there is one", async () => {
		await authScreen("Create account");
		expect(screen.getByTestId("auth-logo").props.accessibilityRole).toBe(
			"image",
		);
		expect(screen.getByText("Create account")).toBeTruthy();
	});

	it("uses the dark lockup in dark mode", async () => {
		writePreference(PREFERENCE_KEYS.appearance, "light");
		const light = await authScreen();
		const lightSource = logoSource();
		await light.unmount();
		writePreference(PREFERENCE_KEYS.appearance, "dark");
		await authScreen();
		expect(logoSource()).toEqual(
			require("../../../../assets/images/fairway-logo-dark.png"),
		);
		expect(lightSource).toEqual(
			require("../../../../assets/images/fairway-logo.png"),
		);
		expect(logoSource()).not.toEqual(lightSource);
	});
});

describe("AuthScreen keeps the main button above the keyboard (APP-1454)", () => {
	const KEYBOARD_TOP = 384;
	const MARGIN = 16;
	/** Window positions of the code field and the button, as on an iPhone SE. */
	let field = { y: 338, height: 48 };
	let button = { y: 394, height: 46 };
	/** The links under the button; only the tests that pass `links` draw them. */
	let footer = { y: 464, height: 44 };
	let keyboardUp = false;
	let showKeyboard = () => {};
	// The preset shares one `measureInWindow` mock between all components.
	const measure = View.prototype.measureInWindow as unknown as jest.Mock;
	const scrollTo = ScrollView.prototype.scrollTo as unknown as jest.Mock;

	beforeEach(() => {
		field = { y: 338, height: 48 };
		button = { y: 394, height: 46 };
		footer = { y: 464, height: 44 };
		keyboardUp = false;
		scrollTo.mockClear();
		measure.mockImplementation(function (
			this: { props: { placeholder?: string; testID?: string } },
			done: (x: number, y: number, width: number, height: number) => void,
		) {
			const { y, height } = this.props.placeholder
				? field
				: this.props.testID === "auth-links"
					? footer
					: button;
			done(24, y, 327, height);
		});
		const keyboard = {
			screenX: 0,
			screenY: KEYBOARD_TOP,
			width: 375,
			height: 667 - KEYBOARD_TOP,
		};
		jest
			.spyOn(Keyboard, "metrics")
			.mockImplementation(() => (keyboardUp ? keyboard : undefined));
		jest.spyOn(Keyboard, "isVisible").mockImplementation(() => keyboardUp);
		jest
			.spyOn(Keyboard, "addListener")
			.mockImplementation((_event, listener) => {
				showKeyboard = () => {
					keyboardUp = true;
					(listener as () => void)();
				};
				return { remove: jest.fn() } as never;
			});
	});

	afterEach(() => {
		measure.mockReset();
		jest.restoreAllMocks();
	});

	const codeForm = (links?: ReactNode) =>
		authScreen(
			"Check your email",
			<>
				<AuthInput placeholder="Code" />
				<AuthSubmit
					label="Verify"
					busy={false}
					disabled={false}
					onPress={jest.fn()}
					testID="submit"
				/>
			</>,
			links,
		);
	const links = <AuthLink label="Use a different email" onPress={jest.fn()} />;
	const focusField = () =>
		fireEvent(screen.getByPlaceholderText("Code"), "focus");
	const moveButton = () => {
		const wrapper = screen.getByTestId("submit").parent;
		if (!wrapper) throw new Error("The button has no wrapper");
		return fireEvent(wrapper, "layout", { nativeEvent: {} });
	};

	it("scrolls until the button, not only the field, is clear", async () => {
		await codeForm();
		await focusField();
		expect(scrollTo).not.toHaveBeenCalled();
		await act(async () => showKeyboard());
		const buttonBottom = button.y + button.height;
		expect(scrollTo).toHaveBeenLastCalledWith({
			y: buttonBottom + MARGIN - KEYBOARD_TOP,
		});
	});

	it("follows the button when a message pushes it down", async () => {
		button = { y: 300, height: 46 };
		field = { y: 240, height: 48 };
		await codeForm();
		await focusField();
		await act(async () => showKeyboard());
		expect(scrollTo).not.toHaveBeenCalled();
		button = { y: 340, height: 46 };
		await moveButton();
		expect(scrollTo).toHaveBeenLastCalledWith({
			y: 340 + 46 + MARGIN - KEYBOARD_TOP,
		});
	});

	it("keeps the field below the status bar when both do not fit", async () => {
		button = { y: 800, height: 46 };
		await codeForm();
		await focusField();
		await act(async () => showKeyboard());
		expect(scrollTo).toHaveBeenLastCalledWith({
			y: field.y - SE.insets.top - MARGIN,
		});
	});

	it("leaves the screen alone when everything fits, or no field has focus", async () => {
		await codeForm();
		await act(async () => showKeyboard());
		await moveButton();
		expect(scrollTo).not.toHaveBeenCalled();
		field = { y: 200, height: 48 };
		button = { y: 256, height: 46 };
		await focusField();
		await act(async () => showKeyboard());
		expect(scrollTo).not.toHaveBeenCalled();
	});

	describe("and the links under it, when they fit (APP-1512)", () => {
		it("scrolls until the links are clear as well", async () => {
			field = { y: 240, height: 48 };
			button = { y: 300, height: 46 };
			footer = { y: 370, height: 44 };
			await codeForm(links);
			await focusField();
			await act(async () => showKeyboard());
			expect(scrollTo).toHaveBeenLastCalledWith({
				y: 370 + 44 + MARGIN - KEYBOARD_TOP,
			});
		});

		it("follows the links when a message pushes them down", async () => {
			field = { y: 200, height: 48 };
			button = { y: 250, height: 46 };
			footer = { y: 310, height: 44 };
			await codeForm(links);
			await focusField();
			await act(async () => showKeyboard());
			expect(scrollTo).not.toHaveBeenCalled();
			footer = { y: 340, height: 44 };
			await fireEvent(screen.getByTestId("auth-links"), "layout", {
				nativeEvent: {},
			});
			expect(scrollTo).toHaveBeenLastCalledWith({
				y: 340 + 44 + MARGIN - KEYBOARD_TOP,
			});
		});

		it("settles for the button when the links would push the field off the top", async () => {
			field = { y: 140, height: 48 };
			button = { y: 394, height: 46 };
			footer = { y: 464, height: 44 };
			await codeForm(links);
			await focusField();
			await act(async () => showKeyboard());
			expect(scrollTo).toHaveBeenLastCalledWith({
				y: button.y + button.height + MARGIN - KEYBOARD_TOP,
			});
		});
	});
});
