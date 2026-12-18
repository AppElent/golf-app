/**
 * `send` runs on the sign-in screen (the address is already typed there) and
 * `verify` / `resend` on `sign-in-code`. Clerk's `signIn` resource survives
 * the navigation in between, the same way `signUp` does for `verify-email`.
 *
 * `verify` / `resend` also finish a password sign-in that asks for a second
 * emailed code (`second-factor.ts`).
 *
 * Core 3 again: calls resolve to `{ error }`, and a verified code still needs
 * `finalize()` before `isSignedIn` flips — at which point the `(auth)` layout
 * redirects and the caller unmounts, so `busy` is only cleared on failure.
 */
import { useSignIn } from "@clerk/expo";
import { useCallback, useState } from "react";
import { useI18n } from "../../../i18n";
import { pickError } from "../clerk-errors";
import { useClerkStep } from "../use-clerk-step";
import { useResend } from "../use-resend";
import { needsSecondFactor } from "./second-factor";

export function useEmailCodeSignIn() {
	const { signIn, errors } = useSignIn();
	const messages = useI18n().t.authErrors;
	const { busy, returned, clearReturned, run } = useClerkStep();
	// Which code is in flight is fixed at mount: verifying or starting over
	// changes the status while `sign-in-code` is still showing.
	const [confirming] = useState(() => needsSecondFactor(signIn.status));

	// The code was right but the account needs a step this app cannot take
	// (an authenticator app, say). Final for this attempt: only starting over
	// clears it, so another tap cannot swap the message for a generic error.
	const [unfinished, setUnfinished] = useState(false);

	const send = useCallback(
		(email: string) =>
			run(async (ok) =>
				ok(await signIn.emailCode.sendCode({ emailAddress: email.trim() })),
			),
		[signIn, run],
	);

	/** Re-sends to the address of the sign-in already in progress. */
	const { resend, resending, notice, clearNotice } = useResend(() =>
		run(
			async (ok) =>
				ok(
					await (confirming
						? signIn.mfa.sendEmailCode()
						: signIn.emailCode.sendCode()),
				),
			"none",
		),
	);

	/**
	 * Drops the attempt so a corrected address starts a fresh sign-in: once
	 * one exists, `sendCode` must not be given an address again.
	 */
	const startOver = useCallback(async () => {
		clearReturned();
		setUnfinished(false);
		await signIn.reset();
	}, [signIn, clearReturned]);

	const verify = useCallback(
		(code: string) => {
			if (unfinished) return Promise.resolve(false);
			clearNotice();
			return run(async (ok) => {
				// Complete already: an earlier `finalize()` failed on a spent code.
				if (signIn.status !== "complete") {
					const verified = await (confirming
						? signIn.mfa.verifyEmailCode({ code })
						: signIn.emailCode.verifyCode({ code }));
					if (!ok(verified)) return false;
				}
				// An account with its own second factor is not done after the code.
				if (signIn.status !== "complete") {
					setUnfinished(true);
					return false;
				}
				return ok(await signIn.finalize());
			}, "hold");
		},
		[signIn, confirming, unfinished, run, clearNotice],
	);

	return {
		/** The code in flight confirms a password sign-in. */
		confirming,
		/** Verified; only `finalize()` is left. */
		codeAccepted: signIn.status === "complete",
		/** Needs a step this app cannot take; only a different email is left. */
		unfinished,
		send,
		resend,
		resending,
		notice,
		startOver,
		verify,
		busy,
		error: unfinished
			? messages.signInStep
			: pickError(errors, returned, messages),
	};
}
