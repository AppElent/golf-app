import { MAX_SUGGESTION_LENGTH } from "@fairway/core/course-suggestion";
import { isScorecardCourse } from "@fairway/core/scorecard";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useEffect, useRef, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { Breadcrumbs } from "../components/Breadcrumbs";
import { ConfirmPanel } from "../components/ConfirmPanel";
import { FIELD, SURFACE } from "../components/classes";
import { Page, PageNote, PageTitle, SectionTitle } from "../components/Page";
import { ScorecardEditor } from "../components/ScorecardEditor";

export const Route = createFileRoute("/courses/$courseId/edit")({
	component: CourseEditor,
});

function CourseEditor() {
	const { courseId } = Route.useParams();
	const data = useQuery(api.courses.get, {
		courseId: courseId as Id<"courses">,
	});
	const updateMeta = useMutation(api.courses.updateMeta);
	const upsertTee = useMutation(api.courses.upsertTee);
	const upsertHole = useMutation(api.courses.upsertHole);
	const fork = useMutation(api.courses.fork);
	const remove = useMutation(api.courses.remove);
	const navigate = useNavigate();

	if (data === undefined) {
		return <PageNote>Loading…</PageNote>;
	}
	if (data === null || data.course.retired) {
		return <PageNote>Course not found.</PageNote>;
	}

	const { course, tees, holes, geometry } = data;
	const refsWithGeometry = new Set(geometry.map((g) => g.ref));
	const tee = tees[0];
	const isCatalog = course.ownerId === undefined;

	const makeCopy = async () => {
		const copyId = await fork({
			courseId: course._id,
			name: `${course.name} (my copy)`,
		});
		navigate({ to: "/courses/$courseId/edit", params: { courseId: copyId } });
	};

	const trail = (
		<Breadcrumbs
			trail={[{ label: "Courses", link: { to: "/courses" } }]}
			current={course.name}
		/>
	);

	if (isScorecardCourse(course)) {
		return (
			<Page>
				{trail}
				<ScorecardEditor key={course._id} data={data} />
			</Page>
		);
	}

	if (isCatalog) {
		return (
			<Page>
				{trail}
				<PageTitle>{course.name}</PageTitle>
				<p className="mt-1 max-w-prose text-label text-moss">
					Catalog course — checked against the club's scorecard and kept the
					same for everyone. Spot a mistake? Suggest a correction, or make your
					own copy to change it for yourself.
				</p>
				<div className="mt-4 flex gap-2">
					<button
						type="button"
						onClick={makeCopy}
						className="rounded-full bg-pine-fill px-5 py-2 font-display text-label font-semibold text-cream"
					>
						Make my copy
					</button>
				</div>
				<Columns>
					<div>
						<SuggestSection courseId={course._id} />
						<TeeList tees={tees} />
					</div>
					<section className="mt-8 lg:mt-6">
						<SectionTitle>Holes</SectionTitle>
						<ul className="mt-3 grid grid-cols-3 gap-2 md:grid-cols-6 lg:grid-cols-3 xl:grid-cols-4">
							{holes.map((hole) => (
								<li
									key={hole._id}
									className={`rounded-xl border ${SURFACE} px-3 py-2 text-label text-ink`}
								>
									<span className="font-display font-semibold">
										{hole.number}
									</span>{" "}
									· par {hole.par ?? "–"} · SI {hole.strokeIndex ?? "–"}
									{hole.lengthMeters ? (
										<span className="block text-caption text-moss">
											{Math.round(hole.lengthMeters)} m
										</span>
									) : null}
								</li>
							))}
						</ul>
					</section>
				</Columns>
			</Page>
		);
	}

	return (
		<Page>
			{trail}
			<PageTitle>Edit my copy</PageTitle>
			<p className="mt-1 max-w-prose text-label text-moss">
				Only you see this copy. Changes here don't touch the catalog — suggest
				them below if everyone should have them.
			</p>

			<Columns>
				<div>
					<MetaSection
						name={course.name}
						city={course.city ?? ""}
						onSave={(name, city) =>
							updateMeta({ courseId: course._id, name, city })
						}
					/>

					<TeeSection
						tee={tee}
						onSave={(name, courseRating, slopeRating) =>
							upsertTee({
								teeId: tee?._id,
								courseId: course._id,
								name,
								courseRating,
								slopeRating,
							})
						}
					/>
				</div>

				<section className="mt-8 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-6">
					<SectionTitle>Holes</SectionTitle>
					<ul className="mt-3 flex flex-col gap-2">
						{holes.map((hole) => (
							<HoleRow
								key={hole._id}
								number={hole.number}
								refLabel={hole.ref}
								par={hole.par}
								strokeIndex={hole.strokeIndex}
								hasGeometry={
									hole.ref !== undefined && refsWithGeometry.has(hole.ref)
								}
								onSave={(par, strokeIndex) =>
									upsertHole({ holeId: hole._id, par, strokeIndex })
								}
							/>
						))}
					</ul>
				</section>

				{/* After the holes on a phone; under the tee in the left column. */}
				{course.forkedFrom ? (
					<div className="lg:col-start-1">
						<SuggestSection courseId={course._id} />
					</div>
				) : null}
			</Columns>

			<DeleteCopy
				onDelete={async () => {
					await remove({ courseId: course._id });
					navigate({ to: "/courses" });
				}}
			/>
		</Page>
	);
}

/** "Delete my copy", confirmed in place. A copy a round is being played on
 *  can't be deleted; the panel says so and stays open. */
function DeleteCopy({ onDelete }: { onDelete: () => Promise<void> }) {
	const [open, setOpen] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const trigger = useRef<HTMLButtonElement>(null);

	async function confirm() {
		setBusy(true);
		setError(null);
		try {
			await onDelete();
		} catch (e) {
			setBusy(false);
			if (e instanceof ConvexError && e.data?.code === "courseInActiveRound") {
				setError(
					"Finish or abandon the round you're playing on this copy first.",
				);
				return;
			}
			setError(
				"Couldn't delete this copy. Check your connection and try again.",
			);
		}
	}

	if (open) {
		return (
			<ConfirmPanel
				title="Delete this copy?"
				description="It's removed from your courses. Rounds you finished on it keep their scores. This can't be undone."
				confirmLabel={busy ? "Deleting…" : "Delete copy"}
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
			Delete my copy
		</button>
	);
}

/** Side panel and main column next to each other from the `lg` breakpoint;
 *  stacked (side panel first) below it. Only on large-screen routes, whose
 *  shell is as wide as the window. */
function Columns({ children }: { children: React.ReactNode }) {
	return (
		<div className="lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-10">
			{children}
		</div>
	);
}

function TeeList({
	tees,
}: {
	tees: ReadonlyArray<{
		_id: string;
		name: string;
		color?: string;
		courseRating: number;
		slopeRating: number;
	}>;
}) {
	return (
		<section className={`mt-6 rounded-2xl border ${SURFACE} p-4`}>
			<SectionTitle>Tees</SectionTitle>
			<ul className="mt-2 flex flex-col gap-1.5">
				{tees.map((t) => (
					<li key={t._id} className="flex items-center gap-2 text-callout">
						<span
							className="size-3 rounded-full border border-control-line"
							style={{ backgroundColor: t.color }}
						/>
						<span className="text-ink">{t.name}</span>
						<span className="ml-auto text-moss">
							CR {t.courseRating.toFixed(1)} · slope {t.slopeRating}
						</span>
					</li>
				))}
			</ul>
		</section>
	);
}

function SuggestSection({ courseId }: { courseId: Id<"courses"> }) {
	const suggest = useMutation(api.courses.suggest);
	const [message, setMessage] = useState("");
	const [state, setState] = useState<"idle" | "sent" | "error">("idle");
	return (
		<section className={`mt-6 rounded-2xl border ${SURFACE} p-4`}>
			<SectionTitle>Suggest a correction</SectionTitle>
			<textarea
				value={message}
				onChange={(e) => {
					setMessage(e.target.value);
					setState("idle");
				}}
				rows={3}
				maxLength={MAX_SUGGESTION_LENGTH}
				placeholder="For example: hole 7 is par 4 since the 2025 card."
				className={`${FIELD} mt-2 w-full px-3 py-2 font-sans text-body`}
			/>
			<div className="mt-2 flex items-center gap-3">
				<button
					type="button"
					disabled={message.trim() === ""}
					onClick={async () => {
						try {
							await suggest({ courseId, message });
							setMessage("");
							setState("sent");
						} catch {
							setState("error");
						}
					}}
					className="rounded-full bg-live px-4 py-1.5 font-display text-footnote font-semibold text-white disabled:opacity-40"
				>
					Send suggestion
				</button>
				{state === "sent" ? (
					<span className="text-footnote text-moss">
						Thanks — we'll check it.
					</span>
				) : state === "error" ? (
					<span className="text-footnote text-flag-ink">
						Couldn't send. Try again.
					</span>
				) : null}
			</div>
		</section>
	);
}

function MetaSection({
	name,
	city,
	onSave,
}: {
	name: string;
	city: string;
	onSave: (name: string, city: string) => void;
}) {
	const [n, setN] = useState(name);
	const [c, setC] = useState(city);
	return (
		<section className={`mt-6 rounded-2xl border ${SURFACE} p-4`}>
			<label className="block text-caption font-semibold uppercase tracking-wide text-moss">
				Name
				<input
					value={n}
					onChange={(e) => setN(e.target.value)}
					className={`${FIELD} mt-1 w-full px-3 py-2 font-sans text-body`}
				/>
			</label>
			<label className="mt-3 block text-caption font-semibold uppercase tracking-wide text-moss">
				City
				<input
					value={c}
					onChange={(e) => setC(e.target.value)}
					className={`${FIELD} mt-1 w-full px-3 py-2 font-sans text-body`}
				/>
			</label>
			<button
				type="button"
				onClick={() => onSave(n, c)}
				className="mt-4 rounded-full bg-pine-fill px-5 py-2 font-display text-label font-semibold text-cream"
			>
				Save details
			</button>
		</section>
	);
}

function TeeSection({
	tee,
	onSave,
}: {
	tee: { name: string; courseRating: number; slopeRating: number } | undefined;
	onSave: (name: string, courseRating: number, slopeRating: number) => void;
}) {
	const [name, setName] = useState(tee?.name ?? "White");
	const [cr, setCr] = useState(String(tee?.courseRating ?? 72));
	const [slope, setSlope] = useState(String(tee?.slopeRating ?? 113));
	return (
		<section className={`mt-4 rounded-2xl border ${SURFACE} p-4`}>
			<SectionTitle>Tee</SectionTitle>
			<div className="mt-3 grid grid-cols-3 gap-3">
				<Field label="Name" value={name} onChange={setName} />
				<Field label="CR" value={cr} onChange={setCr} inputMode="decimal" />
				<Field
					label="Slope"
					value={slope}
					onChange={setSlope}
					inputMode="numeric"
				/>
			</div>
			<button
				type="button"
				onClick={() => onSave(name, Number(cr), Number(slope))}
				className="mt-4 rounded-full bg-pine-fill px-5 py-2 font-display text-label font-semibold text-cream"
			>
				Save tee
			</button>
		</section>
	);
}

function Field({
	label,
	value,
	onChange,
	inputMode,
}: {
	label: string;
	value: string;
	onChange: (v: string) => void;
	inputMode?: "numeric" | "decimal";
}) {
	return (
		<label className="block text-caption font-semibold uppercase tracking-wide text-moss">
			{label}
			<input
				value={value}
				inputMode={inputMode}
				onChange={(e) => onChange(e.target.value)}
				className={`${FIELD} mt-1 w-full px-3 py-2 font-sans text-body`}
			/>
		</label>
	);
}

function HoleRow({
	number,
	refLabel,
	par,
	strokeIndex,
	hasGeometry,
	onSave,
}: {
	number: number;
	refLabel?: string;
	par?: number;
	strokeIndex?: number;
	hasGeometry: boolean;
	onSave: (par: number | null, strokeIndex: number | null) => void;
}) {
	const [p, setP] = useState(par?.toString() ?? "");
	const [si, setSi] = useState(strokeIndex?.toString() ?? "");
	// Keep local inputs in sync if the server value changes under us.
	useEffect(() => setP(par?.toString() ?? ""), [par]);
	useEffect(() => setSi(strokeIndex?.toString() ?? ""), [strokeIndex]);

	const dirty =
		p !== (par?.toString() ?? "") || si !== (strokeIndex?.toString() ?? "");

	return (
		<li
			className={`flex items-center gap-3 rounded-xl border ${SURFACE} px-3 py-2`}
		>
			<span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-pine-fill font-display text-label font-semibold text-cream">
				{refLabel || number}
			</span>
			<label className="text-caption font-semibold uppercase tracking-wide text-moss">
				Par
				<input
					value={p}
					inputMode="numeric"
					onChange={(e) => setP(e.target.value)}
					className={`${FIELD} mt-0.5 w-14 px-2 py-1.5 font-sans text-body`}
				/>
			</label>
			<label className="text-caption font-semibold uppercase tracking-wide text-moss">
				SI
				<input
					value={si}
					inputMode="numeric"
					onChange={(e) => setSi(e.target.value)}
					className={`${FIELD} mt-0.5 w-14 px-2 py-1.5 font-sans text-body`}
				/>
			</label>
			{!hasGeometry ? (
				<span className="ml-auto rounded-full bg-flag/10 px-2 py-1 text-micro font-semibold uppercase tracking-wide text-flag-ink">
					No map
				</span>
			) : null}
			<button
				type="button"
				disabled={!dirty}
				onClick={() =>
					onSave(p === "" ? null : Number(p), si === "" ? null : Number(si))
				}
				className="ml-auto rounded-full bg-live px-3 py-1.5 font-display text-footnote font-semibold text-white disabled:opacity-40"
			>
				Save
			</button>
		</li>
	);
}
