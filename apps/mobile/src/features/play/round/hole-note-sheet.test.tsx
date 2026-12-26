import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { LocaleProvider } from "../../../i18n";
import {
	PREFERENCE_KEYS,
	writePreference,
} from "../../../prefs/local-preference";
import { AppearanceProvider } from "../../../theme";
import { HoleNoteSheet } from "./hole-note-sheet";

jest.mock("react-native-safe-area-context", () => ({
	useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const mockConfirm = jest.fn();
jest.mock("../../../ui/confirm-dialog", () => ({
	useConfirm: () => mockConfirm,
}));

async function open(readOnly = false) {
	writePreference(PREFERENCE_KEYS.locale, "nl");
	const save = jest.fn().mockResolvedValue(null);
	const close = jest.fn();
	const draft = { holeNumber: 10, label: "10", text: "Eik", readOnly };
	const sheet = (connected: boolean) => (
		<AppearanceProvider>
			<LocaleProvider>
				<HoleNoteSheet
					draft={draft}
					save={readOnly || !connected ? undefined : save}
					onClose={close}
				/>
			</LocaleProvider>
		</AppearanceProvider>
	);
	await render(sheet(true));
	if (!readOnly) await press("Notitie wijzigen");
	return { save, close, sheet };
}
const press = (name: string) =>
	fireEvent.press(screen.getByRole("button", { name }));
it("retains a failed draft and commits to the browsed hole on retry", async () => {
	const { save, close } = await open();
	save.mockRejectedValueOnce(new Error());
	const field = screen.getByDisplayValue("Eik");
	expect(field.props.maxLength).toBe(280);
	await fireEvent.changeText(field, "Links");
	await press("Klaar");
	expect(
		screen.getByText("Opslaan mislukt. Probeer het opnieuw."),
	).toBeTruthy();
	expect(close).not.toHaveBeenCalled();
	await press("Klaar");
	expect(save).toHaveBeenLastCalledWith(10, "Links");
	expect(close).toHaveBeenCalledTimes(1);
});
it("offers to resume a cleared draft and explicitly labels removal", async () => {
	const { save, close } = await open();
	await fireEvent.changeText(screen.getByDisplayValue("Eik"), "");
	await press("Annuleren");
	expect(close).not.toHaveBeenCalled();
	expect(mockConfirm).toHaveBeenCalledWith(
		expect.objectContaining({ cancelLabel: "Verder schrijven" }),
	);
	expect(screen.getByDisplayValue("")).toBeTruthy();
	mockConfirm.mockResolvedValueOnce(true);
	await press("Verwijderen");
	expect(save).toHaveBeenCalledWith(10, "");
});
it("reads offline with no field or mutation", async () => {
	const { close, save } = await open(true);
	expect(screen.getByText("Eik")).toBeTruthy();
	expect(screen.queryByDisplayValue("Eik")).toBeNull();
	await press("Klaar");
	expect(close).toHaveBeenCalled();
	expect(save).not.toHaveBeenCalled();
});

it("lets the golfer return to Play during a stalled save without closing twice on acknowledgement", async () => {
	const { save, close } = await open();
	let acknowledge!: () => void;
	const stalled = new Promise<void>((resolve) => {
		acknowledge = resolve;
	});
	save.mockReturnValueOnce(stalled);
	await fireEvent.changeText(screen.getByDisplayValue("Eik"), "Links");
	await press("Klaar");
	expect(close).not.toHaveBeenCalled();
	expect(screen.getByLabelText("Opslaan…")).toBeTruthy();
	expect(screen.queryByRole("button", { name: "Klaar" })).toBeNull();
	await press("Sluiten");
	expect(close).toHaveBeenCalledTimes(1);
	await screen.unmount();
	acknowledge();
	await stalled;
	expect(close).toHaveBeenCalledTimes(1);
	expect(save).toHaveBeenCalledTimes(1);
});

it("keeps a dirty draft while offline and allows saving after reconnecting", async () => {
	const { save, sheet } = await open();
	await fireEvent.changeText(screen.getByDisplayValue("Eik"), "Links");
	await screen.rerender(sheet(false));
	expect(screen.getByRole("button", { name: "Klaar" })).toBeDisabled();
	expect(
		screen.getByText(
			"Je kunt deze notitie wijzigen zodra je weer online bent.",
		),
	).toBeTruthy();
	expect(screen.getByDisplayValue("Links")).toBeTruthy();
	await screen.rerender(sheet(true));
	await press("Klaar");
	expect(save).toHaveBeenCalledWith(10, "Links");
});
it("handles Back on a dirty draft and lets the golfer discard without saving", async () => {
	const { save, close } = await open();
	await fireEvent.changeText(screen.getByDisplayValue("Eik"), "Links");
	const back = () =>
		fireEvent(screen.getByTestId("hole-note-sheet"), "requestClose");
	await back();
	expect(screen.getByDisplayValue("Links")).toBeTruthy();
	mockConfirm.mockResolvedValueOnce(true);
	await back();
	expect(close).toHaveBeenCalledTimes(1);
	expect(save).not.toHaveBeenCalled();
});

it("keeps the draft on cancel and deletes the saved note only on confirmation", async () => {
	const { save, close } = await open();
	await fireEvent.changeText(screen.getByDisplayValue("Eik"), "Links");
	mockConfirm.mockResolvedValueOnce(false);
	await press("Notitie verwijderen");
	expect(mockConfirm).toHaveBeenCalledWith(
		expect.objectContaining({
			title: "Notitie voor hole 10 verwijderen?",
			destructive: true,
		}),
	);
	expect(screen.getByDisplayValue("Links")).toBeTruthy();
	expect(save).not.toHaveBeenCalled();
	expect(close).not.toHaveBeenCalled();
	mockConfirm.mockResolvedValueOnce(true);
	await press("Notitie verwijderen");
	expect(save).toHaveBeenCalledWith(10, "");
	expect(close).toHaveBeenCalledTimes(1);
});

it.each(["offline", "unmounted"])(
	"ignores a delete confirmed after the editor goes %s",
	async (state) => {
		const { save, close, sheet } = await open();
		let answer!: (result: boolean) => void;
		const confirmation = new Promise<boolean>((resolve) => {
			answer = resolve;
		});
		mockConfirm.mockReturnValueOnce(confirmation);
		const button = screen.getByRole("button", { name: "Notitie verwijderen" });
		await fireEvent.press(button);
		expect(mockConfirm).toHaveReturnedWith(confirmation);
		if (state === "offline") await screen.rerender(sheet(false));
		else await screen.unmount();
		await act(async () => {
			answer(true);
			await confirmation;
		});
		expect(save).not.toHaveBeenCalled();
		expect(close).not.toHaveBeenCalled();
		if (state === "offline")
			expect(screen.getByDisplayValue("Eik")).toBeTruthy();
	},
);
