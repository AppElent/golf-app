/**
 * The step Clerk can ask for after a correct password: `needs_client_trust` on
 * a device the account has not used before, `needs_second_factor` with MFA on.
 * Both are completed with the same `signIn.mfa` methods. This app only does the
 * emailed code; MFA methods such as an authenticator app stay on the web.
 */
import type { useSignIn } from "@clerk/expo";

type SignIn = ReturnType<typeof useSignIn>["signIn"];

export function needsSecondFactor(status: SignIn["status"]): boolean {
	return status === "needs_client_trust" || status === "needs_second_factor";
}

/** The emailed-code factor a waiting sign-in offers, or `undefined`. */
export function emailCodeFactor(
	signIn: Pick<SignIn, "status" | "supportedSecondFactors">,
) {
	if (!needsSecondFactor(signIn.status)) return undefined;
	return signIn.supportedSecondFactors.find(
		(factor) => factor.strategy === "email_code",
	);
}
