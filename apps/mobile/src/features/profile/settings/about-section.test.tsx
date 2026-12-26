import { fireEvent, render, screen } from "@testing-library/react-native";
import { LocaleProvider } from "../../../i18n";
import {
	PREFERENCE_KEYS,
	writePreference,
} from "../../../prefs/local-preference";
import { AppearanceProvider } from "../../../theme";
import { openInBrowser } from "../open-in-browser";
import { AboutSection } from "./about-section";

jest.mock("../open-in-browser", () => ({ openInBrowser: jest.fn() }));
jest.mock("../../../ui/inset-list", () =>
	jest.requireActual("../../../ui/inset-list.tsx"),
);
jest.mock("expo-application", () => ({ nativeBuildVersion: "42" }));
jest.mock("expo-updates", () => ({ isEmbeddedLaunch: true }));

it.each([
	[
		"en",
		"ABOUT FAIRWAY",
		"© OpenStreetMap contributors",
		"Opens in the browser",
		"This page could not be opened. Try again in a moment.",
	],
	[
		"nl",
		"OVER FAIRWAY",
		"© OpenStreetMap-bijdragers",
		"Opent in de browser",
		"Deze pagina kon niet worden geopend. Probeer het zo opnieuw.",
	],
] as const)(
	"links map credits and keeps the build label in %s",
	async (locale, header, title, hint, message) => {
		writePreference(PREFERENCE_KEYS.locale, locale);
		await render(
			<AppearanceProvider>
				<LocaleProvider>
					<AboutSection />
				</LocaleProvider>
			</AppearanceProvider>,
		);
		expect(screen.getByText(header)).toBeTruthy();
		expect(screen.getByText(/(Versie|Version).*42/)).toBeTruthy();
		const row = screen.getByRole("button", { name: title });
		expect(row.props.accessibilityHint).toBe(hint);
		await fireEvent.press(row);
		expect(openInBrowser).toHaveBeenCalledWith(
			"https://www.openstreetmap.org/copyright",
			{ title, message },
		);
	},
);
