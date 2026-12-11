/**
 * iOS keeps the first accessibility label it made from a tab's title, so each
 * tab states its own and VoiceOver follows a language change (APP-1488).
 */
import { act, render } from "@testing-library/react-native";
import type { ReactNode } from "react";
import TabsLayout from "../../app/(app)/(tabs)/_layout";
import { type Locale, LocaleProvider, useI18n } from "../i18n";
import { AppearanceProvider } from "../theme";

interface TriggerProps {
	name: string;
	accessibilityLabel?: string;
	children: ReactNode;
}

/** The tabs as last drawn, by route name. */
const mockTabs = new Map<string, { visible?: string; spoken?: string }>();

jest.mock("expo-router/native-tabs", () => {
	const { Children, isValidElement } =
		jest.requireActual<typeof import("react")>("react");
	const Label = (_props: { children: string }) => null;
	const Trigger = ({ name, accessibilityLabel, children }: TriggerProps) => {
		let visible: string | undefined;
		Children.forEach(children, (child) => {
			if (isValidElement<{ children: string }>(child) && child.type === Label) {
				visible = child.props.children;
			}
		});
		mockTabs.set(name, { visible, spoken: accessibilityLabel });
		return null;
	};
	const NativeTabs = ({ children }: { children: ReactNode }) => children;
	return {
		NativeTabs: Object.assign(NativeTabs, {
			Trigger: Object.assign(Trigger, { Label, Icon: () => null }),
		}),
	};
});

let setLocale: (next: Locale) => void;
function LanguageControl() {
	setLocale = useI18n().setLocale;
	return null;
}

const both = (text: string) => ({ visible: text, spoken: text });
const ENGLISH = {
	"(home)": both("Home"),
	rounds: both("Rounds"),
	stats: both("Stats"),
	profile: both("Profile"),
};
const DUTCH = {
	"(home)": both("Home"),
	rounds: both("Rondes"),
	stats: both("Statistieken"),
	profile: both("Profiel"),
};

it("gives each tab its visible label as accessibility label, in the chosen language", async () => {
	await render(
		<AppearanceProvider>
			<LocaleProvider>
				<LanguageControl />
				<TabsLayout />
			</LocaleProvider>
		</AppearanceProvider>,
	);
	expect(Object.fromEntries(mockTabs)).toEqual(ENGLISH);

	for (const [locale, tabs] of [
		["nl", DUTCH],
		["en", ENGLISH],
		["nl", DUTCH],
	] as const) {
		await act(async () => setLocale(locale));
		expect(Object.fromEntries(mockTabs)).toEqual(tabs);
	}
});
