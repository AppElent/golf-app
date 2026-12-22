import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { LocaleProvider } from "../../../i18n";
import { en } from "../../../i18n/messages/en";
import { AppearanceProvider } from "../../../theme";
import { emailToParam } from "./email-param";
import { SignInCodeScreen } from "./sign-in-code-screen";

const ok = { error: null };
const copy = en.verifyEmail;

const mockSignIn = {
	status: "needs_client_trust",
	finalize: jest.fn(),
	reset: jest.fn(),
	emailCode: { sendCode: jest.fn(), verifyCode: jest.fn() },
	mfa: { sendEmailCode: jest.fn(), verifyEmailCode: jest.fn() },
};
const mockBack = jest.fn();
const mockHeld = jest.fn();

jest.mock("@clerk/expo", () => ({
	useSignIn: () => ({
		signIn: mockSignIn,
		errors: { fields: {}, global: null },
	}),
	useAuth: () => ({ isSignedIn: false }),
}));
jest.mock("expo-router", () => ({
	useRouter: () => ({ back: mockBack }),
	usePreventRemove: (held: boolean) => mockHeld(held),
	Stack: { Screen: () => null },
	useLocalSearchParams: () => ({ email: mockEmail }),
}));
const mockEmail = emailToParam("s**@example.test");

beforeEach(() => {
	jest.clearAllMocks();
	mockSignIn.status = "needs_client_trust";
	mockSignIn.finalize.mockResolvedValue(ok);
	mockSignIn.reset.mockImplementation(async () => {
		mockSignIn.status = "needs_identifier";
		return ok;
	});
	for (const fn of [
		mockSignIn.emailCode.sendCode,
		mockSignIn.mfa.sendEmailCode,
	])
		fn.mockResolvedValue(ok);
	for (const fn of [
		mockSignIn.emailCode.verifyCode,
		mockSignIn.mfa.verifyEmailCode,
	])
		fn.mockImplementation(async () => {
			mockSignIn.status = "complete";
			return ok;
		});
});

const renderScreen = () =>
	render(
		<SafeAreaProvider
			initialMetrics={{
				frame: { x: 0, y: 0, width: 375, height: 667 },
				insets: { top: 20, right: 0, bottom: 0, left: 0 },
			}}
		>
			<LocaleProvider>
				<AppearanceProvider>
					<SignInCodeScreen />
				</AppearanceProvider>
			</LocaleProvider>
		</SafeAreaProvider>,
	);

async function enter(code: string) {
	await fireEvent.changeText(screen.getByPlaceholderText(copy.code), code);
	await press(copy.submit);
}

async function press(label: string) {
	await act(async () => {
		fireEvent.press(screen.getByText(label));
	});
}

it.each(["needs_client_trust", "needs_second_factor"])(
	"finishes a password sign-in at %s",
	async (status) => {
		mockSignIn.status = status;
		await renderScreen();
		expect(screen.getByText(copy.confirmTitle)).toBeTruthy();
		expect(screen.getByText(/s\*\*@example\.test/)).toBeTruthy();

		await enter("424242");
		expect(mockSignIn.mfa.verifyEmailCode).toHaveBeenCalledWith({
			code: "424242",
		});
		expect(mockSignIn.emailCode.verifyCode).not.toHaveBeenCalled();
		expect(mockSignIn.finalize).toHaveBeenCalledTimes(1);
		// The status is `complete` now; the copy must not change under the user.
		expect(screen.getByText(copy.confirmTitle)).toBeTruthy();
	},
);

it("shows a wrong code and does not sign in", async () => {
	mockSignIn.mfa.verifyEmailCode.mockResolvedValue({
		error: { code: "form_code_incorrect" },
	});
	await renderScreen();
	await enter("000000");
	expect(screen.getByText(en.authErrors.codeIncorrect)).toBeTruthy();
	expect(mockSignIn.finalize).not.toHaveBeenCalled();
});

it("retries only finalize() after it failed on a verified code", async () => {
	mockSignIn.finalize.mockResolvedValueOnce({
		error: { code: "network_error" },
	});
	await renderScreen();
	await enter("424242");
	expect(screen.getByText(en.authErrors.network)).toBeTruthy();
	await press(copy.submit);
	expect(mockSignIn.mfa.verifyEmailCode).toHaveBeenCalledTimes(1);
	expect(mockSignIn.finalize).toHaveBeenCalledTimes(2);
});

it("sends a new second-factor code", async () => {
	await renderScreen();
	await press(copy.resend);
	expect(mockSignIn.mfa.sendEmailCode).toHaveBeenCalledTimes(1);
	expect(mockSignIn.emailCode.sendCode).not.toHaveBeenCalled();
	expect(screen.getByText(copy.resent)).toBeTruthy();
});

it("has no code to resend once only finalize() is left", async () => {
	mockSignIn.finalize.mockResolvedValueOnce({
		error: { code: "network_error" },
	});
	await renderScreen();
	await enter("424242");
	await press(copy.resend);
	expect(mockSignIn.mfa.sendEmailCode).not.toHaveBeenCalled();
	expect(mockSignIn.emailCode.sendCode).not.toHaveBeenCalled();
});

it("says another step is needed when the code does not complete the sign-in", async () => {
	mockSignIn.status = "needs_first_factor";
	mockSignIn.emailCode.verifyCode.mockImplementation(async () => {
		mockSignIn.status = "needs_second_factor";
		return ok;
	});
	await renderScreen();
	await enter("424242");
	expect(screen.getByText(en.authErrors.signInStep)).toBeTruthy();
	expect(mockSignIn.finalize).not.toHaveBeenCalled();

	// Final for this attempt: neither Verify, the keyboard nor a new code
	// replaces the message.
	await press(copy.submit);
	await act(async () => {
		fireEvent(screen.getByPlaceholderText(copy.code), "submitEditing");
	});
	await press(copy.resend);
	expect(mockSignIn.emailCode.verifyCode).toHaveBeenCalledTimes(1);
	expect(mockSignIn.emailCode.sendCode).not.toHaveBeenCalled();
	expect(mockSignIn.finalize).not.toHaveBeenCalled();
	expect(screen.getByText(en.authErrors.signInStep)).toBeTruthy();

	// A different email still drops the attempt.
	await press(copy.changeEmail);
	expect(mockSignIn.reset).toHaveBeenCalledTimes(1);
	expect(mockBack).toHaveBeenCalledTimes(1);
});

it("lets a wrong code be retried", async () => {
	mockSignIn.mfa.verifyEmailCode.mockResolvedValueOnce({
		error: { code: "form_code_incorrect" },
	});
	await renderScreen();
	await enter("000000");
	expect(screen.getByText(en.authErrors.codeIncorrect)).toBeTruthy();
	await enter("424242");
	expect(mockSignIn.mfa.verifyEmailCode).toHaveBeenCalledTimes(2);
	expect(mockSignIn.finalize).toHaveBeenCalledTimes(1);
});

it("cannot check a code while a new one is being sent", async () => {
	mockSignIn.mfa.sendEmailCode.mockReturnValue(new Promise(() => {}));
	await renderScreen();
	await press(copy.resend);
	await enter("424242");
	expect(mockSignIn.mfa.verifyEmailCode).not.toHaveBeenCalled();
	expect(mockHeld).toHaveBeenLastCalledWith(true);
});

it("cannot be left or send a code while one is being checked", async () => {
	mockSignIn.mfa.verifyEmailCode.mockReturnValue(new Promise(() => {}));
	await renderScreen();
	expect(mockHeld).toHaveBeenLastCalledWith(false);
	await enter("424242");
	expect(mockHeld).toHaveBeenLastCalledWith(true);
	await press(copy.resend);
	expect(mockSignIn.mfa.sendEmailCode).not.toHaveBeenCalled();
	await press(copy.changeEmail);
	expect(mockSignIn.reset).not.toHaveBeenCalled();
	expect(mockBack).not.toHaveBeenCalled();
});

it("drops the attempt for a different email", async () => {
	await renderScreen();
	await press(copy.changeEmail);
	expect(mockSignIn.reset).toHaveBeenCalledTimes(1);
	expect(mockBack).toHaveBeenCalledTimes(1);
});

it("keeps passwordless sign-in on the first-factor methods", async () => {
	mockSignIn.status = "needs_first_factor";
	await renderScreen();
	expect(screen.getByText(copy.title)).toBeTruthy();
	await press(copy.resend);
	expect(mockSignIn.emailCode.sendCode).toHaveBeenCalledWith();
	await enter("424242");
	expect(mockSignIn.emailCode.verifyCode).toHaveBeenCalledWith({
		code: "424242",
	});
	expect(mockSignIn.mfa.verifyEmailCode).not.toHaveBeenCalled();
	expect(mockSignIn.finalize).toHaveBeenCalledTimes(1);
});
