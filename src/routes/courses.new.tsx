import {
	detailIssues,
	MAX_COURSE_TEXT,
	MAX_SCORECARD_COURSES,
} from "@fairway/core/scorecard";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { useState } from "react";
import { api } from "../../convex/_generated/api";
import { Breadcrumbs } from "../components/Breadcrumbs";
import { FIELD, SURFACE } from "../components/classes";
import { Page, PageTitle } from "../components/Page";
import {
	CheckboxRow,
	FieldError,
	FieldLabel,
	fieldClass,
	PRIMARY_BUTTON,
	Segmented,
} from "../components/scorecard-fields";

export const Route = createFileRoute("/courses/new")({
	component: NewCourseScreen,
});

type Field = "club" | "name" | "city";

const FIELDS: ReadonlyArray<{ field: Field; label: string }> = [
	{ field: "club", label: "Club" },
	{ field: "name", label: "Course name" },
	{ field: "city", label: "City" },
];

/** A course typed in from a club's scorecard (APP-1251): its details here,
 *  the card itself on the edit page that follows. */
function NewCourseScreen() {
	const create = useMutation(api.courses.create);
	const navigate = useNavigate();
	const [values, setValues] = useState<Record<Field, string>>({
		club: "",
		name: "",
		city: "",
	});
	const [holeCount, setHoleCount] = useState<9 | 18>(18);
	const [suggest, setSuggest] = useState(true);
	const [shown, setShown] = useState<Partial<Record<Field, string>>>({});
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	async function submit(event: React.FormEvent) {
		event.preventDefault();
		const issues = detailIssues(values);
		setShown(Object.fromEntries(issues.map((i) => [i.field, i.message])));
		setError(null);
		if (issues.length > 0) {
			document.getElementById(`new-course-${issues[0].field}`)?.focus();
			return;
		}
		setBusy(true);
		try {
			const courseId = await create({ ...values, holeCount, suggest });
			navigate({ to: "/courses/$courseId/edit", params: { courseId } });
		} catch (e) {
			setBusy(false);
			if (e instanceof ConvexError && e.data?.code === "tooManyCourses") {
				setError(
					`You have ${MAX_SCORECARD_COURSES} courses of your own. Delete one you no longer play first.`,
				);
			} else if (
				e instanceof ConvexError &&
				e.data?.code === "invalidScorecard"
			) {
				const list = e.data.issues as Array<{ field: string; message: string }>;
				setShown(Object.fromEntries(list.map((i) => [i.field, i.message])));
			} else {
				setError(
					"Couldn't create the course. Check your connection and try again.",
				);
			}
		}
	}

	return (
		<Page>
			<Breadcrumbs
				trail={[{ label: "Courses", link: { to: "/courses" } }]}
				current="New course"
			/>
			<PageTitle>New course from a scorecard</PageTitle>
			<p className="mt-1 max-w-prose text-label text-moss">
				Only you see this course. It has no map, so the phone shows no distances
				to the green. Your scores and handicap work as usual.
			</p>

			<form
				noValidate
				onSubmit={submit}
				className={`mt-6 max-w-lg rounded-2xl border ${SURFACE} p-4`}
			>
				{FIELDS.map(({ field, label }) => {
					const id = `new-course-${field}`;
					const message = shown[field];
					return (
						<div key={field} className="mb-4">
							<FieldLabel htmlFor={id}>{label}</FieldLabel>
							<input
								id={id}
								value={values[field]}
								maxLength={MAX_COURSE_TEXT + 20}
								autoComplete="off"
								aria-invalid={message ? true : undefined}
								aria-describedby={message ? `${id}-error` : undefined}
								onChange={(e) => {
									setValues({ ...values, [field]: e.target.value });
									setShown({ ...shown, [field]: undefined });
								}}
								className={`${FIELD} ${fieldClass(Boolean(message))} mt-1 w-full px-3 py-2.5 font-sans text-body`}
							/>
							<FieldError id={`${id}-error`} message={message} />
						</div>
					);
				})}

				<FieldLabel as="p" id="new-course-holes">
					Holes
				</FieldLabel>
				<Segmented
					labelledBy="new-course-holes"
					value={holeCount}
					onChange={setHoleCount}
					options={[
						{ value: 9, label: "9 holes" },
						{ value: 18, label: "18 holes" },
					]}
				/>
				<p className="mt-2 text-footnote text-moss">
					18 holes can also be played as 1–9 or 10–18. A club with 27 holes?
					Make one course per combination on its card.
				</p>

				<CheckboxRow
					className="mt-5"
					checked={suggest}
					onChange={setSuggest}
					label="Also suggest it to Fairway"
					hint="We can then see this course and add it for everyone, with a map. You can undo this later."
				/>

				<button
					type="submit"
					disabled={busy}
					className={`${PRIMARY_BUTTON} mt-6`}
				>
					{busy ? "Creating…" : "Continue to the scorecard"}
				</button>
				{error ? (
					<p
						role="alert"
						className="mt-3 text-label font-semibold text-flag-ink"
					>
						{error}
					</p>
				) : null}
			</form>
		</Page>
	);
}
