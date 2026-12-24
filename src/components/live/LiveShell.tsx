import { normalizeCode } from "@fairway/core/competition";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import type { LiveCompetition } from "../../../convex/competitions";
import { CTA, FIELD } from "../classes";
import { formatDay, useLiveText } from "./messages";

/** The green band at the top of every live page: name, course, format, state. */
export function LiveHeader({
	competition,
	offline,
}: {
	competition: Pick<
		LiveCompetition,
		"name" | "courseName" | "format" | "scoring" | "date" | "finished"
	>;
	offline?: boolean;
}) {
	const { t, locale } = useLiveText();
	const state = competition.finished ? t.final : offline ? t.offline : t.live;
	return (
		<header className="bg-pine-fill px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-4 text-cream md:rounded-b-2xl">
			<p className="font-display text-caption font-semibold tracking-[0.14em] text-cream uppercase">
				{t.appName}
			</p>
			<h1 className="mt-1 font-display text-title-sm font-bold tracking-tight [overflow-wrap:anywhere] md:text-3xl">
				{competition.name}
			</h1>
			<p className="mt-1 text-label text-cream">
				{competition.courseName} ·{" "}
				{competition.format === "stableford" ? t.stableford : t.stroke}{" "}
				{competition.scoring === "net" ? t.net : t.gross} ·{" "}
				{formatDay(competition.date, locale)}
			</p>
			<p className="mt-2 flex items-center gap-1.5 text-label font-semibold text-cream">
				<span
					aria-hidden
					className={`size-2 rounded-full ${offline && !competition.finished ? "bg-flag" : "bg-mint"}`}
				/>
				{state}
			</p>
		</header>
	);
}

/** The one "not found" answer, for an unknown code and a deleted competition. */
export function NotFound({ initial = "" }: { initial?: string }) {
	const { t } = useLiveText();
	return (
		<main className="mx-auto max-w-[430px] px-5 pt-16 pb-16 text-center">
			<h1 className="font-display text-title-sm font-bold text-ink">
				{t.notFoundTitle}
			</h1>
			<p className="mt-2 text-body text-moss">{t.notFoundBody}</p>
			<CodeForm initial={initial} />
		</main>
	);
}

/** `/live`: the field to type a code. */
export function CodeEntry() {
	const { t } = useLiveText();
	return (
		<main className="mx-auto max-w-[430px] px-5 pt-16 pb-16">
			<p className="font-display text-label font-semibold tracking-[0.14em] text-moss uppercase">
				{t.appName}
			</p>
			<h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink">
				{t.codeTitle}
			</h1>
			<p className="mt-2 text-body text-moss">{t.codeHelp}</p>
			<CodeForm />
		</main>
	);
}

function CodeForm({ initial = "" }: { initial?: string }) {
	const { t } = useLiveText();
	const navigate = useNavigate();
	const [text, setText] = useState(initial);
	const [error, setError] = useState(false);
	return (
		<form
			action="/live"
			className="mt-6 flex flex-col gap-3"
			onSubmit={(e) => {
				e.preventDefault();
				const code = normalizeCode(text);
				if (!code) {
					setError(true);
					return;
				}
				navigate({ to: "/live/$code", params: { code } });
			}}
		>
			<label className="sr-only" htmlFor="live-code">
				{t.codeLabel}
			</label>
			<input
				id="live-code"
				name="code"
				value={text}
				onChange={(e) => {
					setText(e.target.value);
					setError(false);
				}}
				autoCapitalize="characters"
				autoComplete="off"
				spellCheck={false}
				maxLength={9}
				aria-invalid={error}
				aria-describedby={error ? "live-code-error" : undefined}
				placeholder="K7M 4QP"
				className={`${FIELD} h-14 w-full text-center font-display text-title-sm font-bold tracking-[0.12em] uppercase`}
			/>
			{error ? (
				<p id="live-code-error" className="text-label text-flag-ink">
					{t.codeInvalid}
				</p>
			) : null}
			<button type="submit" className={CTA}>
				{t.open}
			</button>
		</form>
	);
}
