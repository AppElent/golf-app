import {
	SCORECARD_TEES,
	type ScorecardIssue,
	type TeeMarker,
	teeColor,
} from "@fairway/core/scorecard";
import { useBlocker, useNavigate } from "@tanstack/react-router";
import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { Plus, X } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import {
	addTee,
	checkDraft,
	draftFromCourse,
	freeMarkers,
	type HoleDraft,
	issueCount,
	removeTee,
	type ScorecardDraft,
	sameDraft,
	type TeeDraft,
} from "../lib/scorecard-draft";
import { ConfirmPanel } from "./ConfirmPanel";
import { FIELD, SURFACE } from "./classes";
import { PageTitle, SectionTitle } from "./Page";
import {
	CheckboxRow,
	FieldError,
	FieldLabel,
	fieldClass,
	PRIMARY_BUTTON,
} from "./scorecard-fields";

const teeName = (marker: TeeMarker) =>
	SCORECARD_TEES.find((t) => t.marker === marker)?.en ?? marker;

const CELL = `${FIELD} w-full min-w-0 px-2 py-1.5 font-sans text-callout tabular-nums`;

type Data = {
	course: Doc<"courses">;
	suggested?: boolean;
	tees: ReadonlyArray<Doc<"tees">>;
	holes: ReadonlyArray<Doc<"holes">>;
};

/**
 * A scorecard course's editor (APP-1251): details, tees and every hole in one
 * form with one Save. An incomplete card saves; a value that breaks a rule is
 * named at its field and blocks Save. Leaving with unsaved changes asks first.
 */
export function ScorecardEditor({ data }: { data: Data }) {
	const courseId = data.course._id;
	const saveScorecard = useMutation(api.courses.saveScorecard);
	const navigate = useNavigate();
	const initial = useMemo(() => draftFromCourse(data), [data]);
	const [saved, setSaved] = useState(initial);
	const [draft, setDraft] = useState(initial);
	const [saving, setSaving] = useState(false);
	const [saveError, setSaveError] = useState<string | null>(null);
	// Rules the server refused that the form missed, until the next edit.
	const [serverIssues, setServerIssues] = useState<ScorecardIssue[]>([]);

	const draftCheck = checkDraft(draft);
	const byField = new Map(draftCheck.byField);
	for (const issue of serverIssues) {
		if (!byField.has(issue.field)) byField.set(issue.field, issue.message);
	}
	const check = {
		...draftCheck,
		byField,
		issues: [...draftCheck.issues, ...serverIssues],
	};
	const dirty = !sameDraft(draft, saved);
	const problems = issueCount(check.issues);

	// Set when the course is deleted, so leaving for the list isn't blocked.
	const deleted = useRef(false);
	const blocker = useBlocker({
		shouldBlockFn: () => dirty && !deleted.current,
		enableBeforeUnload: () => dirty,
		withResolver: true,
	});

	async function save() {
		setSaving(true);
		setSaveError(null);
		try {
			await saveScorecard({ courseId, ...check.card });
			setSaved(draft);
		} catch (e) {
			const refused =
				e instanceof ConvexError && e.data?.code === "invalidScorecard";
			if (refused) setServerIssues((e.data.issues ?? []) as ScorecardIssue[]);
			setSaveError(
				refused
					? "The card has a value Fairway can't save. Check the marked fields."
					: "Couldn't save the card. Check your connection and try again.",
			);
		} finally {
			setSaving(false);
		}
	}

	const update = (change: (d: ScorecardDraft) => ScorecardDraft) => {
		setServerIssues([]);
		setDraft((d) => change(d));
	};

	return (
		<>
			<PageTitle>{saved.name || "Your course"}</PageTitle>
			<p className="mt-1 max-w-prose text-label text-moss">
				Your own course, from the scorecard. Only you see it.
			</p>

			<div className="lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start lg:gap-x-8">
				<div>
					<DetailsCard draft={draft} errors={check.byField} update={update} />
					<TeesCard
						draft={draft}
						errors={check.byField}
						holeCount={draft.holes.length}
						update={update}
					/>
					<CatalogCard
						courseId={courseId}
						suggested={data.suggested ?? false}
					/>
				</div>
				<div>
					<HolesCard draft={draft} errors={check.byField} update={update} />
					<div
						className={`mt-4 flex items-center gap-4 rounded-2xl border ${SURFACE} p-4`}
					>
						<p className="flex-1 text-callout text-ink" aria-live="polite">
							{problems > 0 ? (
								<>
									<strong className="font-semibold text-flag-ink">
										{problems === 1 ? "1 thing" : `${problems} things`} to fix.
									</strong>{" "}
								</>
							) : null}
							{check.progress.complete && problems === 0 ? (
								<>
									<strong className="font-semibold">Ready to play.</strong> Pick
									it on your phone.
								</>
							) : (
								`${check.progress.filled} of ${check.progress.total} holes filled in`
							)}
						</p>
						<button
							type="button"
							disabled={!dirty || problems > 0 || saving}
							onClick={save}
							className={PRIMARY_BUTTON}
						>
							{saving ? "Saving…" : dirty ? "Save" : "Saved"}
						</button>
					</div>
					{saveError ? (
						<p
							role="alert"
							className="mt-2 text-label font-semibold text-flag-ink"
						>
							{saveError}
						</p>
					) : null}
				</div>
			</div>

			{blocker.status === "blocked" ? (
				<ConfirmPanel
					title="Leave without saving?"
					description="Your changes to the card are lost."
					confirmLabel="Leave"
					cancelLabel="Stay"
					onConfirm={blocker.proceed}
					onCancel={blocker.reset}
					className="fixed inset-x-4 bottom-28 z-20 mx-auto max-w-md bg-surface shadow-xl"
				/>
			) : null}

			<DeleteCourse
				courseId={courseId}
				onDeleted={() => {
					deleted.current = true;
					navigate({ to: "/courses" });
				}}
			/>
		</>
	);
}

type CardProps = {
	draft: ScorecardDraft;
	errors: Map<string, string>;
	update: (change: (d: ScorecardDraft) => ScorecardDraft) => void;
};

function DetailsCard({ draft, errors, update }: CardProps) {
	const fields = [
		{ field: "club", label: "Club" },
		{ field: "name", label: "Course name" },
		{ field: "city", label: "City" },
	] as const;
	return (
		<section className={`mt-6 rounded-2xl border ${SURFACE} p-4`}>
			<SectionTitle>Details</SectionTitle>
			{fields.map(({ field, label }) => {
				const id = `card-${field}`;
				const message = errors.get(field);
				return (
					<div key={field} className="mt-3">
						<FieldLabel htmlFor={id}>{label}</FieldLabel>
						<input
							id={id}
							value={draft[field]}
							autoComplete="off"
							aria-invalid={message !== undefined ? true : undefined}
							aria-describedby={message ? `${id}-error` : undefined}
							onChange={(e) =>
								update((d) => ({ ...d, [field]: e.target.value }))
							}
							className={`${FIELD} ${fieldClass(message !== undefined)} mt-1 w-full px-3 py-2.5 font-sans text-body`}
						/>
						<FieldError id={`${id}-error`} message={message} />
					</div>
				);
			})}
		</section>
	);
}

function TeesCard({
	draft,
	errors,
	holeCount,
	update,
}: CardProps & { holeCount: number }) {
	const [picking, setPicking] = useState(false);
	const errorsId = useId();
	const free = freeMarkers(draft);
	const setTee = (marker: TeeMarker, change: Partial<TeeDraft>) =>
		update((d) => ({
			...d,
			tees: d.tees.map((t) => (t.marker === marker ? { ...t, ...change } : t)),
		}));

	return (
		<section className={`mt-4 rounded-2xl border ${SURFACE} p-4`}>
			<SectionTitle>Tees</SectionTitle>
			{draft.tees.length > 0 ? (
				<table className="mt-2 w-full border-collapse text-left">
					<caption className="sr-only">
						Course rating and slope per tee, for men and women
					</caption>
					<thead>
						<tr className="text-caption font-semibold uppercase tracking-wide text-moss">
							<th scope="col" className="pb-1 font-semibold">
								Tee
							</th>
							<th scope="col" colSpan={2} className="pb-1 font-semibold">
								Men · CR / slope
							</th>
							<th scope="col" colSpan={2} className="pb-1 font-semibold">
								Women · CR / slope
							</th>
							<th scope="col" className="pb-1">
								<span className="sr-only">Remove</span>
							</th>
						</tr>
					</thead>
					<tbody>
						{draft.tees.map((tee) => {
							const name = teeName(tee.marker);
							const lines = (["men", "women"] as const).flatMap((g) =>
								(["cr", "slope"] as const).flatMap((k) => {
									const m = errors.get(`tee.${tee.marker}.${g}.${k}`);
									return m ? [m] : [];
								}),
							);
							const own = errors.get(`tee.${tee.marker}`);
							const messages = [...new Set([...(own ? [own] : []), ...lines])];
							const messagesId = `${errorsId}-${tee.marker}`;
							const cell = (
								gender: "men" | "women",
								kind: "cr" | "slope",
								key: keyof TeeDraft,
								label: string,
							) => (
								<td className="py-1.5 pr-1.5">
									<input
										aria-label={`${name}, ${gender}, ${label}`}
										inputMode={kind === "cr" ? "decimal" : "numeric"}
										value={tee[key]}
										aria-invalid={
											errors.has(`tee.${tee.marker}.${gender}.${kind}`) ||
											undefined
										}
										aria-describedby={
											errors.has(`tee.${tee.marker}.${gender}.${kind}`) || own
												? messagesId
												: undefined
										}
										onChange={(e) =>
											setTee(tee.marker, { [key]: e.target.value })
										}
										className={`${CELL} ${fieldClass(errors.has(`tee.${tee.marker}.${gender}.${kind}`))} max-w-16`}
									/>
								</td>
							);
							return (
								<TeeRows
									key={tee.marker}
									messages={messages}
									messagesId={messagesId}
								>
									<th scope="row" className="py-1.5 pr-2 font-normal">
										<span className="flex items-center gap-2 text-callout text-ink">
											<TeeDot marker={tee.marker} />
											{name}
										</span>
									</th>
									{cell("men", "cr", "menCr", "course rating")}
									{cell("men", "slope", "menSlope", "slope")}
									{cell("women", "cr", "womenCr", "course rating")}
									{cell("women", "slope", "womenSlope", "slope")}
									<td className="py-1.5 text-right">
										<button
											type="button"
											aria-label={`Remove ${name} tee`}
											onClick={() => update((d) => removeTee(d, tee.marker))}
											className="rounded-full p-1.5 text-moss hover:text-flag-ink"
										>
											<X className="size-4" />
										</button>
									</td>
								</TeeRows>
							);
						})}
					</tbody>
				</table>
			) : null}
			<p className="mt-2 text-footnote text-moss">
				{holeCount === 9
					? "Leave men or women empty if the card has no rating. A 9-hole card can print the 9-hole rating."
					: "Leave men or women empty if the card has no rating."}
			</p>

			{free.length > 0 ? (
				picking ? (
					<fieldset className="mt-3">
						<legend className="text-footnote text-moss">
							Which tee colour?
						</legend>
						<div className="mt-2 flex flex-wrap gap-2">
							{free.map((marker) => (
								<button
									key={marker}
									type="button"
									onClick={() => {
										update((d) => addTee(d, marker));
										setPicking(false);
									}}
									className="flex items-center gap-2 rounded-full border border-control-line px-3 py-1.5 font-display text-label font-semibold text-ink"
								>
									<TeeDot marker={marker} />
									{teeName(marker)}
								</button>
							))}
							<button
								type="button"
								onClick={() => setPicking(false)}
								className="rounded-full px-3 py-1.5 font-display text-label text-moss"
							>
								Cancel
							</button>
						</div>
					</fieldset>
				) : (
					<button
						type="button"
						onClick={() => setPicking(true)}
						className="mt-3 flex items-center gap-1.5 rounded-full border border-control-line px-4 py-2 font-display text-label font-semibold text-ink"
					>
						<Plus className="size-4" />
						Add tee
					</button>
				)
			) : null}
		</section>
	);
}

function TeeRows({
	messages,
	messagesId,
	children,
}: {
	messages: string[];
	messagesId: string;
	children: React.ReactNode;
}) {
	return (
		<>
			<tr className="border-t border-card-line">{children}</tr>
			{messages.length > 0 ? (
				<tr>
					<td id={messagesId} colSpan={6} className="pb-1.5">
						{messages.map((m) => (
							<p key={m} className="text-footnote font-semibold text-flag-ink">
								{m}
							</p>
						))}
					</td>
				</tr>
			) : null}
		</>
	);
}

function TeeDot({ marker }: { marker: TeeMarker }) {
	return (
		<span
			aria-hidden
			className="size-3 shrink-0 rounded-full border border-control-line"
			style={{ backgroundColor: teeColor(marker) }}
		/>
	);
}

function CatalogCard({
	courseId,
	suggested,
}: {
	courseId: Id<"courses">;
	suggested: boolean;
}) {
	const setSuggested = useMutation(api.courses.setSuggested);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(false);
	// Shown at once; the server's answer settles it (and undoes it on failure).
	const [pending, setPending] = useState<boolean | null>(null);
	const checked = pending ?? suggested;
	return (
		<section className={`mt-4 rounded-2xl border ${SURFACE} p-4`}>
			<SectionTitle>Fairway catalog</SectionTitle>
			<CheckboxRow
				className="mt-3"
				checked={checked}
				disabled={busy}
				onChange={async (next) => {
					setBusy(true);
					setError(false);
					setPending(next);
					try {
						await setSuggested({ courseId, suggested: next });
					} catch {
						setError(true);
					} finally {
						setPending(null);
						setBusy(false);
					}
				}}
				label="Suggested to Fairway"
				hint={
					checked
						? "We check it against the club's card once it's complete. Untick to withdraw it."
						: "Tick to suggest it. We can then add it for everyone, with a map."
				}
			/>
			{error ? (
				<p
					role="alert"
					className="mt-2 text-footnote font-semibold text-flag-ink"
				>
					Couldn't change this. Try again.
				</p>
			) : null}
		</section>
	);
}

function HolesCard({ draft, errors, update }: CardProps) {
	const setHole = (number: number, change: (h: HoleDraft) => HoleDraft) =>
		update((d) => ({
			...d,
			holes: d.holes.map((h) => (h.number === number ? change(h) : h)),
		}));
	const holeMessages = draft.holes.flatMap((hole) =>
		[...errors.entries()]
			.filter(([field, m]) => field.startsWith(`hole.${hole.number}.`) && m)
			.map(([, m]) => m),
	);
	const cardMessage = errors.get("holes");
	const invalid = (field: string) => errors.has(field);
	const messagesId = useId();
	const messages = [
		...new Set(holeMessages),
		...(cardMessage ? [cardMessage] : []),
	];
	// The duplicate stroke index's second hole has no line of its own: it
	// points at its twin's.
	const describedBy = (field: string) => {
		let message = errors.get(field);
		if (message === undefined) return undefined;
		if (!message && field.endsWith(".strokeIndex")) {
			const number = Number(field.split(".")[1]);
			const index = draft.holes.find((h) => h.number === number)?.strokeIndex;
			const twin = draft.holes.find(
				(h) =>
					h.number !== number &&
					h.strokeIndex === index &&
					errors.get(`hole.${h.number}.strokeIndex`),
			);
			message = twin ? errors.get(`hole.${twin.number}.strokeIndex`) : "";
		}
		return message ? `${messagesId}-${messages.indexOf(message)}` : undefined;
	};

	return (
		<section className={`mt-6 rounded-2xl border ${SURFACE} p-4`}>
			<SectionTitle>Scorecard</SectionTitle>
			<div className="-mx-1 mt-2 overflow-x-auto px-1">
				<table className="w-full border-collapse text-left">
					<caption className="sr-only">
						Par, stroke index and length in metres per hole
					</caption>
					<thead>
						<tr className="text-caption font-semibold uppercase tracking-wide text-moss">
							<th scope="col" className="w-10 pb-1 font-semibold">
								Hole
							</th>
							<th scope="col" className="pb-1 font-semibold">
								Par
							</th>
							<th scope="col" className="pb-1 font-semibold">
								SI
							</th>
							{draft.tees.map((tee) => (
								<th key={tee.marker} scope="col" className="pb-1 font-semibold">
									<span className="flex items-center gap-1.5">
										<TeeDot marker={tee.marker} />
										{teeName(tee.marker)} m
									</span>
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{draft.holes.map((hole) => (
							<tr key={hole.number}>
								<th
									scope="row"
									className="py-1 pr-2 font-display text-callout font-semibold text-ink"
								>
									{hole.number}
								</th>
								<td className="py-1 pr-1.5">
									<input
										aria-label={`Hole ${hole.number}, par`}
										inputMode="numeric"
										value={hole.par}
										aria-invalid={
											invalid(`hole.${hole.number}.par`) || undefined
										}
										aria-describedby={describedBy(`hole.${hole.number}.par`)}
										onChange={(e) =>
											setHole(hole.number, (h) => ({
												...h,
												par: e.target.value,
											}))
										}
										className={`${CELL} ${fieldClass(invalid(`hole.${hole.number}.par`))}`}
									/>
								</td>
								<td className="py-1 pr-1.5">
									<input
										aria-label={`Hole ${hole.number}, stroke index`}
										inputMode="numeric"
										value={hole.strokeIndex}
										aria-invalid={
											invalid(`hole.${hole.number}.strokeIndex`) || undefined
										}
										aria-describedby={describedBy(
											`hole.${hole.number}.strokeIndex`,
										)}
										onChange={(e) =>
											setHole(hole.number, (h) => ({
												...h,
												strokeIndex: e.target.value,
											}))
										}
										className={`${CELL} ${fieldClass(invalid(`hole.${hole.number}.strokeIndex`))}`}
									/>
								</td>
								{draft.tees.map((tee) => {
									const field = `hole.${hole.number}.length.${tee.marker}`;
									return (
										<td key={tee.marker} className="py-1 pr-1.5">
											<input
												aria-label={`Hole ${hole.number}, ${teeName(tee.marker)} tee, metres`}
												inputMode="numeric"
												value={hole.lengths[tee.marker] ?? ""}
												aria-invalid={invalid(field) || undefined}
												aria-describedby={describedBy(field)}
												onChange={(e) =>
													setHole(hole.number, (h) => ({
														...h,
														lengths: {
															...h.lengths,
															[tee.marker]: e.target.value,
														},
													}))
												}
												className={`${CELL} ${fieldClass(invalid(field))}`}
											/>
										</td>
									);
								})}
							</tr>
						))}
					</tbody>
				</table>
			</div>
			{messages.map((m, i) => (
				<p
					key={m}
					id={`${messagesId}-${i}`}
					className="mt-2 text-footnote font-semibold text-flag-ink"
				>
					{m}
				</p>
			))}
		</section>
	);
}

/** "Delete course", confirmed in place. Refused during a round on it. */
function DeleteCourse({
	courseId,
	onDeleted,
}: {
	courseId: Id<"courses">;
	onDeleted: () => void;
}) {
	const remove = useMutation(api.courses.remove);
	const [open, setOpen] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const trigger = useRef<HTMLButtonElement>(null);

	async function confirm() {
		setBusy(true);
		setError(null);
		try {
			await remove({ courseId });
			onDeleted();
		} catch (e) {
			setBusy(false);
			setError(
				e instanceof ConvexError && e.data?.code === "courseInActiveRound"
					? "Finish or abandon the round you're playing on this course first."
					: "Couldn't delete this course. Check your connection and try again.",
			);
		}
	}

	if (open) {
		return (
			<ConfirmPanel
				title="Delete this course?"
				description="It's removed from your courses, and a suggestion to Fairway is withdrawn. Rounds you finished on it keep their scores. This can't be undone."
				confirmLabel={busy ? "Deleting…" : "Delete course"}
				onConfirm={confirm}
				onCancel={() => {
					setOpen(false);
					setError(null);
				}}
				disabled={busy}
				error={error}
				returnFocusTo={trigger}
				className="mt-8 max-w-md"
			/>
		);
	}
	return (
		<button
			ref={trigger}
			type="button"
			onClick={() => setOpen(true)}
			className="mt-8 rounded-full border border-flag/40 px-5 py-2 font-display text-label font-semibold text-flag-ink"
		>
			Delete course
		</button>
	);
}
