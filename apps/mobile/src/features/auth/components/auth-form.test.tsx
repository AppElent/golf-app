import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import {
	PREFERENCE_KEYS,
	writePreference,
} from "../../../prefs/local-preference";
import { AppearanceProvider } from "../../../theme";
import { AuthScreen } from "./auth-form";

const authScreen = (title?: string) =>
	render(
		<AppearanceProvider>
			<AuthScreen title={title}>
				<Text>form</Text>
			</AuthScreen>
		</AppearanceProvider>,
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
