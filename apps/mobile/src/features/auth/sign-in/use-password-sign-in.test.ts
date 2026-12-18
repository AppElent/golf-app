import { act, renderHook } from "@testing-library/react-native";
import { LocaleProvider } from "../../../i18n";
import { en } from "../../../i18n/messages/en";
import { usePasswordSignIn } from "./use-password-sign-in";

const ok = { error: null };
const EMAIL = { strategy: "email_code", safeIdentifier: "s**@example.test" };
const TOTP = { strategy: "totp" };

const mockSignIn = {
	status: "needs_identifier",
	supportedSecondFactors: [] as { strategy: string }[],
	password: jest.fn(),
	finalize: jest.fn(),
	mfa: { sendEmailCode: jest.fn() },
};

jest.mock("@clerk/expo", () => ({
	useSignIn: () => ({
		signIn: mockSignIn,
		errors: { fields: {}, global: null },
	}),
}));

beforeEach(() => {
	jest.clearAllMocks();
	mockSignIn.status = "needs_identifier";
	mockSignIn.supportedSecondFactors = [];
	mockSignIn.finalize.mockResolvedValue(ok);
	mockSignIn.mfa.sendEmailCode.mockResolvedValue(ok);
});

function passwordEndsAt(status: string, factors: { strategy: string }[] = []) {
	mockSignIn.password.mockImplementation(async () => {
		mockSignIn.status = status;
		mockSignIn.supportedSecondFactors = factors;
		return ok;
	});
}

async function submit() {
	const { result } = await renderHook(() => usePasswordSignIn(), {
		wrapper: LocaleProvider,
	});
	let codeSentTo: string | null = null;
	await act(async () => {
		codeSentTo = await result.current.submit(" sam@example.test ", "pw");
	});
	return { codeSentTo, busy: result.current.busy, error: result.current.error };
}

it("finalizes a complete sign-in and stays busy for the redirect", async () => {
	passwordEndsAt("complete");
	expect(await submit()).toEqual({ codeSentTo: null, busy: true, error: null });
	expect(mockSignIn.password).toHaveBeenCalledWith({
		identifier: "sam@example.test",
		password: "pw",
	});
	expect(mockSignIn.finalize).toHaveBeenCalledTimes(1);
	expect(mockSignIn.mfa.sendEmailCode).not.toHaveBeenCalled();
});

it.each(["needs_client_trust", "needs_second_factor"])(
	"emails a code at %s",
	async (status) => {
		passwordEndsAt(status, [TOTP, EMAIL]);
		expect(await submit()).toEqual({
			codeSentTo: "s**@example.test",
			busy: false,
			error: null,
		});
		expect(mockSignIn.mfa.sendEmailCode).toHaveBeenCalledTimes(1);
		expect(mockSignIn.finalize).not.toHaveBeenCalled();
	},
);

it("stays on the form when the code cannot be sent", async () => {
	passwordEndsAt("needs_client_trust", [EMAIL]);
	mockSignIn.mfa.sendEmailCode.mockResolvedValue({
		error: { code: "too_many_requests" },
	});
	expect(await submit()).toEqual({
		codeSentTo: null,
		busy: false,
		error: en.authErrors.tooManyRequests,
	});
});

it("explains a second factor the app cannot complete", async () => {
	const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
	passwordEndsAt("needs_second_factor", [TOTP, { strategy: "backup_code" }]);
	expect(await submit()).toEqual({
		codeSentTo: null,
		busy: false,
		error: en.authErrors.signInStep,
	});
	expect(mockSignIn.mfa.sendEmailCode).not.toHaveBeenCalled();
	expect(mockSignIn.finalize).not.toHaveBeenCalled();
	warn.mockRestore();
});

it("shows why the password was refused", async () => {
	mockSignIn.password.mockResolvedValue({
		error: { code: "form_password_incorrect" },
	});
	expect(await submit()).toEqual({
		codeSentTo: null,
		busy: false,
		error: en.authErrors.passwordIncorrect,
	});
	expect(mockSignIn.finalize).not.toHaveBeenCalled();
});
