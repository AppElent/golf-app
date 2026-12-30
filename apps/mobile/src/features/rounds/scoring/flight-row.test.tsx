import { fireEvent, render, screen } from "@testing-library/react-native";
import { useState } from "react";
import { type Locale, LocaleProvider } from "../../../i18n";
import {
	PREFERENCE_KEYS,
	writePreference,
} from "../../../prefs/local-preference";
import { AppearanceProvider } from "../../../theme";
import { FlightRow, splitsWord } from "./flight-row";
import type { ScoreDraft } from "./score-model";

const empty: ScoreDraft = {
	strokes: null,
	putts: null,
	fir: null,
	firMiss: null,
	girMiss: null,
	bunker: false,
	penalties: 0,
	teeClub: null,
	teeClubDefault: false,
	teeClubId: null,
	nr: false,
};

function Row() {
	const [draft, setDraft] = useState(empty);
	const [expanded, setExpanded] = useState(false);
	return (
		<FlightRow
			name="Piet"
			par={4}
			draft={draft}
			detail=""
			expanded={expanded}
			onExpandedChange={setExpanded}
			onChange={(patch) => setDraft((d) => ({ ...d, ...patch }))}
		/>
	);
}

async function renderIn(locale: Locale) {
	writePreference(PREFERENCE_KEYS.locale, locale);
	await render(
		<AppearanceProvider>
			<LocaleProvider>
				<Row />
			</LocaleProvider>
		</AppearanceProvider>,
	);
}

const hint = (n: number) =>
	screen.getByRole("radio", { name: `Piet: ${n}` }).props.accessibilityHint;

describe("a selected score says a second tap clears it (APP-915)", () => {
	it.each([
		["en", "Tap again to clear the score"],
		["nl", "Tik nogmaals om de score te wissen"],
	] as const)("in %s", async (locale, text) => {
		await renderIn(locale);
		expect(hint(4)).toBeUndefined();

		await fireEvent.press(screen.getByRole("radio", { name: "Piet: 4" }));
		expect(hint(4)).toBe(text);
		expect(hint(5)).toBeUndefined();

		await fireEvent.press(screen.getByRole("radio", { name: "Piet: 4" }));
		expect(
			screen.getByRole("radio", { name: "Piet: 4" }).props.accessibilityState,
		).toMatchObject({ checked: false });
		expect(hint(4)).toBeUndefined();
	});
});

describe("a long guest name (APP-893, APP-1021)", () => {
	const name = "Maximiliaan van Oldenbarnevelt-Hoogstraten";
	const renderRow = async (rowName: string) => {
		writePreference(PREFERENCE_KEYS.locale, "en");
		await render(
			<AppearanceProvider>
				<LocaleProvider>
					<FlightRow
						name={rowName}
						par={4}
						draft={empty}
						detail=""
						expanded={false}
						onExpandedChange={() => {}}
						onChange={() => {}}
					/>
				</LocaleProvider>
			</AppearanceProvider>,
		);
		return screen.getByLabelText(rowName);
	};
	const layout = (
		label: ReturnType<typeof screen.getByLabelText>,
		lines: string[],
	) =>
		fireEvent(label, "textLayout", {
			nativeEvent: { lines: lines.map((text) => ({ text })) },
		});

	it("wraps between words beside the buttons and is read in full", async () => {
		const label = await renderRow("Jan de Vries");
		await layout(label, ["Jan de ", "Vries"]);
		expect(
			screen.getByLabelText("Jan de Vries").props.numberOfLines,
		).toBeUndefined();
		expect(label.props.children).toBe("Jan de Vries");
	});

	it("takes its own line above the buttons when a word would be cut", async () => {
		const label = await renderRow(name);
		await layout(label, ["Maximili", "aan van ", "Oldenbarn"]);
		const stacked = screen.getByLabelText(name);
		// Its own line: two lines at full size, never shrunk.
		expect(stacked.props.numberOfLines).toBe(2);
		expect(stacked.props.adjustsFontSizeToFit).toBeUndefined();
		expect(stacked.props.children).toBe(name);
	});
});

describe("splitsWord", () => {
	it("is true only when a line ends inside a word", () => {
		expect(splitsWord(["Maximili", "aan"])).toBe(true);
		expect(
			splitsWord(["Maximiliaan van ", "Oldenbarnevelt-", "Hoogstraten"]),
		).toBe(false);
		expect(splitsWord(["Piet"])).toBe(false);
	});
});
