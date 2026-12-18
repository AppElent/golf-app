/**
 * Email + password, all the way to an active session.
 *
 * Clerk **Core 3** (`@clerk/expo`) trap: a successful `signIn.password()`
 * leaves the sign-in `'complete'` but **not** signed in. `finalize()` is
 * what promotes it to the active session — skipping it produces a flow that
 * reports success and leaves the person exactly where they were.
 *
 * On a device the account has not used before, Clerk stops at
 * `needs_client_trust` and wants an emailed code too. `submit` sends it and
 * resolves to the address it went to, for `sign-in-code` to finish.
 *
 * Nothing here navigates. When `finalize()` lands, `isSignedIn` flips, the
 * `(auth)` layout redirects, and this component unmounts out from under the
 * caller — which is also why `busy` is only ever cleared on the failure
 * paths.
 */
import { useSignIn } from "@clerk/expo";
import { useCallback, useState } from "react";
import { useI18n } from "../../../i18n";
import { pickError } from "../clerk-errors";
import { useClerkStep } from "../use-clerk-step";
import { emailCodeFactor } from "./second-factor";

export function usePasswordSignIn() {
	const { signIn, errors } = useSignIn();
	const messages = useI18n().t.authErrors;
	const { busy, returned, run } = useClerkStep();
	const [override, setOverride] = useState<string | null>(null);

	const submit = useCallback(
		async (email: string, password: string): Promise<string | null> => {
			setOverride(null);
			let codeSentTo: string | null = null;
			await run(async (ok) => {
				const attempt = await signIn.password({
					identifier: email.trim(),
					password,
				});
				if (!ok(attempt)) return false;

				const factor = emailCodeFactor(signIn);
				if (factor) {
					if (ok(await signIn.mfa.sendEmailCode()))
						codeSentTo = factor.safeIdentifier;
					// Not signed in yet, so the form must not stay busy.
					return false;
				}

				if (signIn.status !== "complete") {
					if (__DEV__) {
						console.warn(
							`[auth] sign-in stopped at an unhandled status: ${signIn.status}`,
						);
					}
					setOverride(messages.signInStep);
					return false;
				}

				return ok(await signIn.finalize());
			}, "hold");
			return codeSentTo;
		},
		[signIn, run, messages],
	);

	return {
		submit,
		busy,
		error: override ?? pickError(errors, returned, messages),
	};
}
