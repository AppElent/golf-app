import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { LocaleProvider } from "../../../i18n";
import { en } from "../../../i18n/messages/en";
import { AppearanceProvider } from "../../../theme";
import { emailToParam } from "./email-param";
import { SignInScreen } from "./sign-in-screen";

const copy = en.signIn;
const ok = { error: null };

const mockSignIn = {
	status: "needs_identifier",
	supportedSecondFactors: [] as object[],
	password: jest.fn(),
	emailCode: { sendCode: jest.fn() },
	mfa: { sendEmailCode: jest.fn() },
};
const mockErrors = { fields: {} as object, global: null };
const mockRouter = { push: jest.fn(), replace: jest.fn() };

jest.mock("@clerk/expo", () => ({
	useSignIn: () => ({
		signIn: mockSignIn,
		errors: mockErrors,
	}),
}));
jest.mock("../../../auth/config", () => ({ devLogin: null }));
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));
jest.mock("../components/social-buttons", () => ({
	SocialButtons: () => null,
}));

const tree = () => (
	<SafeAreaProvider
		initialMetrics={{
			frame: { x: 0, y: 0, width: 375, height: 667 },
			insets: { top: 20, right: 0, bottom: 0, left: 0 },
		}}
	>
		<LocaleProvider>
			<AppearanceProvider>
				<SignInScreen />
			</AppearanceProvider>
		</LocaleProvider>
	</SafeAreaProvider>
);
const renderScreen = () => render(tree());

async function press(target: Parameters<typeof fireEvent.press>[0]) {
	await act(async () => {
		fireEvent.press(target);
	});
}

beforeEach(() => {
	jest.clearAllMocks();
	mockErrors.fields = {};
	mockSignIn.status = "needs_identifier";
	mockSignIn.supportedSecondFactors = [];
});

it("opens the code screen, and nothing else while the password is checked", async () => {
	let answer: (result: typeof ok) => void = () => {};
	mockSignIn.password.mockReturnValue(
		new Promise((resolve) => {
			answer = resolve;
		}),
	);
	mockSignIn.mfa.sendEmailCode.mockResolvedValue(ok);
	await renderScreen();
	await fireEvent.changeText(
		screen.getByPlaceholderText(copy.email),
		"sam@example.test",
	);
	await fireEvent.changeText(screen.getByPlaceholderText(copy.password), "pw");
	await act(async () => {
		fireEvent.press(screen.getByTestId("sign-in-submit"));
	});
	expect(mockSignIn.password).toHaveBeenCalledTimes(1);

	for (const label of [copy.createAccount, copy.emailCode])
		await act(async () => {
			fireEvent.press(screen.getByText(label));
		});
	expect(mockRouter.replace).not.toHaveBeenCalled();
	expect(mockSignIn.emailCode.sendCode).not.toHaveBeenCalled();

	await act(async () => {
		mockSignIn.status = "needs_client_trust";
		mockSignIn.supportedSecondFactors = [
			{ strategy: "email_code", safeIdentifier: "s**@example.test" },
		];
		answer(ok);
	});
	expect(mockRouter.push).toHaveBeenCalledTimes(1);
	expect(mockRouter.push).toHaveBeenCalledWith({
		pathname: "/sign-in-code",
		params: { email: emailToParam("s**@example.test") },
	});
	// A wrong code over there is not this form's error.
	mockErrors.fields = { code: { code: "form_code_incorrect" } };
	await screen.rerender(tree());
	expect(screen.queryByText(en.authErrors.codeIncorrect)).toBeNull();
});

it("replaces the sign-in code hint with the password's own outcome", async () => {
	await renderScreen();
	await press(screen.getByText(copy.emailCode));
	expect(screen.getByText(copy.emailFirst)).toBeTruthy();

	mockSignIn.password.mockImplementation(async () => {
		mockSignIn.status = "needs_second_factor";
		mockSignIn.supportedSecondFactors = [{ strategy: "totp" }];
		return ok;
	});
	await fireEvent.changeText(
		screen.getByPlaceholderText(copy.email),
		"sam@example.test",
	);
	await fireEvent.changeText(screen.getByPlaceholderText(copy.password), "pw");
	await press(screen.getByTestId("sign-in-submit"));
	expect(screen.getByText(en.authErrors.signInStep)).toBeTruthy();
	expect(screen.queryByText(copy.emailFirst)).toBeNull();
});

it("leaves the reset screen's errors there, and still shows its own", async () => {
	mockSignIn.password.mockImplementation(async () => {
		mockErrors.fields = { password: { code: "form_password_incorrect" } };
		return { error: { code: "form_password_incorrect" } };
	});
	await renderScreen();
	await fireEvent.changeText(
		screen.getByPlaceholderText(copy.email),
		"sam@example.test",
	);
	await fireEvent.changeText(screen.getByPlaceholderText(copy.password), "pw");
	await press(screen.getByTestId("sign-in-submit"));
	expect(screen.getByText(en.authErrors.passwordIncorrect)).toBeTruthy();

	await press(screen.getByText(en.resetPassword.forgot));
	expect(mockRouter.push).toHaveBeenCalledWith(
		expect.objectContaining({ pathname: "/forgot-password" }),
	);
	expect(screen.queryByText(en.authErrors.passwordIncorrect)).toBeNull();
	// The reset screen fails on the same Clerk attempt, then the user comes back.
	mockErrors.fields = { identifier: { code: "form_identifier_not_found" } };
	await screen.rerender(tree());
	expect(screen.queryByText(en.authErrors.identifierNotFound)).toBeNull();

	await press(screen.getByTestId("sign-in-submit"));
	expect(mockSignIn.password).toHaveBeenCalledTimes(2);
	expect(screen.getByText(en.authErrors.passwordIncorrect)).toBeTruthy();
});
