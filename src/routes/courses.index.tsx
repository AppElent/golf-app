import { isScorecardCourse } from "@fairway/core/scorecard";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { ChevronRight, MapPin, Pencil, Plus } from "lucide-react";
import { api } from "../../convex/_generated/api";
import { SURFACE } from "../components/classes";
import { Page, PageTitle } from "../components/Page";

export const Route = createFileRoute("/courses/")({ component: CoursesScreen });

function CoursesScreen() {
	const courses = useQuery(api.courses.list);

	return (
		<Page>
			<div className="flex flex-wrap items-start justify-between gap-4">
				<div>
					<PageTitle>Courses</PageTitle>
					<p className="mt-1 max-w-prose text-label text-moss">
						The course catalog is checked against each club's scorecard. Make
						your own copy to change a course, or suggest a correction. Club not
						listed? Type in its scorecard and play it on your phone.
					</p>
				</div>
				<Link
					to="/courses/new"
					className="flex items-center gap-1.5 rounded-full bg-pine-fill px-5 py-2.5 font-display text-label font-bold text-cream"
				>
					<Plus className="size-4" />
					New course from a scorecard
				</Link>
			</div>

			{courses === undefined ? (
				<p className="mt-8 text-label text-stone">Loading…</p>
			) : courses.length === 0 ? (
				<p className="mt-8 text-label text-stone">
					No courses yet — run the seed action to sync the course catalog.
				</p>
			) : (
				<ul className="mt-6 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
					{courses.map((course) => (
						<li key={course._id}>
							<Link
								to="/courses/$courseId/edit"
								params={{ courseId: course._id }}
								className={`flex h-full items-center justify-between rounded-2xl border ${SURFACE} px-4 py-4 shadow-sm`}
							>
								<span>
									<span className="block font-display text-row font-semibold text-ink">
										{course.name}
									</span>
									{isScorecardCourse(course) ? (
										<span className="mt-0.5 block text-footnote text-moss">
											{[course.club, course.city].filter(Boolean).join(" · ")}
										</span>
									) : course.city ? (
										<span className="mt-0.5 flex items-center gap-1 text-footnote text-moss">
											<MapPin className="size-3.5" />
											{course.city}
										</span>
									) : null}
								</span>
								{isScorecardCourse(course) ? (
									<span className="shrink-0 text-right text-caption font-semibold uppercase leading-tight tracking-wide text-live-ink">
										My course
										<span className="block">No map</span>
									</span>
								) : course.ownerId ? (
									<span className="flex items-center gap-1.5 text-caption font-semibold uppercase tracking-wide text-live-ink">
										My copy
										<Pencil className="size-4" />
									</span>
								) : (
									<ChevronRight className="size-4 text-moss" />
								)}
							</Link>
						</li>
					))}
				</ul>
			)}
		</Page>
	);
}
