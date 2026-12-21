import { render, screen, waitFor } from "@testing-library/react-native";
import feed from "../../../../../../packages/core/src/__fixtures__/whats-new-feed.json";
import { type Locale, LocaleProvider } from "../../../i18n";
import {
	PREFERENCE_KEYS,
	writePreference,
} from "../../../prefs/local-preference";
import { AppearanceProvider } from "../../../theme";
import { resetWhatsNewForTests } from "./use-whats-new";
import { WhatsNewScreen } from "./whats-new-screen";

jest.mock("../../../ui/inset-list", () =>
	jest.requireActual("../../../ui/inset-list.tsx"),
);
jest.mock("expo-web-browser", () => ({
	openBrowserAsync: jest.fn(() => Promise.resolve({ type: "opened" })),
}));
jest.mock("expo-constants", () => ({
	__esModule: true,
	default: { expoConfig: { version: "1.0.0" } },
}));

const fetchFeed = jest.spyOn(globalThis, "fetch");

async function renderIn(locale: Locale) {
	writePreference(PREFERENCE_KEYS.locale, locale);
	await render(
		<AppearanceProvider>
			<LocaleProvider>
				<WhatsNewScreen />
			</LocaleProvider>
		</AppearanceProvider>,
	);
}

beforeEach(() => {
	resetWhatsNewForTests();
	fetchFeed.mockReset();
	fetchFeed.mockImplementation(() =>
		Promise.resolve({
			ok: true,
			json: async () => feed,
		} as unknown as Response),
	);
});

it.each([
	["nl", "Versie 1.0.0 · Deze versie", "25 november 2026"],
	["en", "Version 1.0.0 · This version", "25 November 2026"],
] as const)(
	"lists the releases this phone may see, in %s",
	async (locale, header, date) => {
		await renderIn(locale);
		expect(await screen.findByText(header)).toBeTruthy();
		expect(screen.getByText(date)).toBeTruthy();
		// 1.1.0 is not in the App Store yet, and this phone runs 1.0.0.
		expect(screen.queryByText(/1\.1\.0/)).toBeNull();
	},
);

it("labels screenshots in the app's language and sizes them from the feed", async () => {
	const shot = {
		url: "https://appelent.nl/assets/hole.webp",
		width: 402,
		height: 630,
		alt: { nl: "De hole van boven", en: "The hole from above" },
	};
	const withShot = structuredClone(feed);
	const item = withShot.releases.find((r) => r.id === "1.0.0")?.updates[0]
		?.new[0];
	if (!item) throw new Error("fixture has no 1.0.0 item");
	item.screenshots = [shot];
	fetchFeed.mockImplementation(() =>
		Promise.resolve({
			ok: true,
			json: async () => withShot,
		} as unknown as Response),
	);
	await renderIn("nl");
	const image = await screen.findByLabelText(shot.alt.nl);
	expect(image.props.style).toEqual(
		expect.arrayContaining([{ aspectRatio: shot.width / shot.height }]),
	);
});

it("says so, and links to appelent.nl, when the feed will not load", async () => {
	fetchFeed.mockRejectedValue(new TypeError("Network request failed"));
	await renderIn("en");
	await waitFor(() =>
		expect(screen.getByText("Can't load what's new")).toBeTruthy(),
	);
	expect(screen.getByRole("button", { name: "Open appelent.nl" })).toBeTruthy();
});
