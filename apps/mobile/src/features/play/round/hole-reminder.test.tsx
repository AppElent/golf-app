import {
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react-native";
import { useState } from "react";
import { LocaleProvider } from "../../../i18n";
import {
	PREFERENCE_KEYS,
	writePreference,
} from "../../../prefs/local-preference";
import { AppearanceProvider } from "../../../theme";
import { HoleNoteSheet, type NoteDraft } from "./hole-note-sheet";
import { HoleReminder, holeNoteAction } from "./hole-reminder";

jest.mock("react-native-safe-area-context", () => ({
	useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("expo-symbols", () => ({ SymbolView: () => null }));
jest.mock("../../../ui/confirm-dialog", () => ({
	useConfirm: () => jest.fn(),
}));

const save = jest.fn().mockResolvedValue(null);
function Reminder({ text, editable }: { text?: string; editable: boolean }) {
	const [draft, show] = useState<NoteDraft | null>(null);
	const action = holeNoteAction(
		10,
		"10",
		[
			{ holeNumber: 1, text: "Water" },
			...(text ? [{ holeNumber: 10, text }] : []),
		],
		editable,
		show,
	);
	return (
		<>
			{action ? (
				<HoleReminder
					top={100}
					left={100}
					text={action.text}
					onPress={action.open}
				/>
			) : null}
			{draft ? (
				<HoleNoteSheet
					draft={draft}
					save={editable ? save : undefined}
					onClose={() => show(null)}
				/>
			) : null}
		</>
	);
}
async function open(editable: boolean, text?: string) {
	save.mockClear();
	writePreference(PREFERENCE_KEYS.locale, "nl");
	await render(
		<AppearanceProvider>
			<LocaleProvider>
				<Reminder text={text} editable={editable} />
			</LocaleProvider>
		</AppearanceProvider>,
	);
}
it("saves a new back-nine reminder in two taps excluding typing", async () => {
	await open(true);
	await fireEvent.press(
		screen.getByRole("button", { name: "Notitie toevoegen" }),
	);
	const input = screen.getByDisplayValue("");
	expect(input.props.autoFocus).toBe(true);
	await fireEvent.changeText(input, "Richt op de eik");
	expect(save).not.toHaveBeenCalled();
	await fireEvent.press(screen.getByRole("button", { name: "Klaar" }));
	expect(save).toHaveBeenCalledWith(10, "Richt op de eik");
	expect(screen.queryByTestId("hole-note-sheet")).toBeNull();
});
it.each([true, false])(
	"shows the reminder before aiming and opens without a keyboard (editable %s)",
	async (editable) => {
		const note = "Richt op de eik.\nGreen loopt af.";
		await open(editable, note);
		expect(screen.getByText("Richt op de eik. Green loopt af.")).toBeTruthy();
		expect(screen.queryByText("Water")).toBeNull();
		await fireEvent.press(
			screen.getByRole("button", { name: /Holenotitie. Richt/ }),
		);
		expect(
			within(screen.getByTestId("hole-note-sheet")).getByText(note),
		).toBeTruthy();
		expect(screen.queryByDisplayValue(note)).toBeNull();
		expect(screen.queryByText("Notitie verwijderen")).toBeNull();
		if (editable) {
			await fireEvent.press(screen.getByText("Notitie wijzigen"));
			expect(screen.getByDisplayValue(note).props.autoFocus).toBe(true);
		} else expect(screen.queryByText("Notitie wijzigen")).toBeNull();
		expect(save).not.toHaveBeenCalled();
	},
);
it("offers no write without a course hole or a live connection", () => {
	expect(holeNoteAction(undefined, 10, [], true, jest.fn())).toBeUndefined();
	expect(holeNoteAction(10, 10, [], false, jest.fn())).toBeUndefined();
});

it("marks a long preview as abbreviated and opens the complete tee instruction", async () => {
	const note =
		"Richt op de linkerkant van de fairway. Vanaf de achterste tee moet je over de bunker aan de rechterkant.";
	await open(true, note);
	expect(screen.getByText(note)).toHaveProp("numberOfLines", 2);
	expect(screen.getByText(note)).toHaveProp("ellipsizeMode", "tail");
	const button = screen.getByRole("button", { name: `Holenotitie. ${note}` });
	expect(button).toHaveProp("accessibilityHint", "Notitie bekijken");
	await fireEvent.press(button);
	expect(
		within(screen.getByTestId("hole-note-sheet")).getByText(note),
	).toBeTruthy();
	expect(screen.queryByDisplayValue(note)).toBeNull();
});
