import { Link, type LinkProps } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";

export type Crumb = { label: string; link: Pick<LinkProps, "to" | "params"> };

/**
 * A nested page's trail from its collection index down to itself
 * (web-design.md). Labels arrive ready to show; the last step is the current
 * page and has no link.
 */
export function Breadcrumbs({
	trail,
	current,
}: {
	trail: ReadonlyArray<Crumb>;
	current: string;
}) {
	return (
		<nav aria-label="Breadcrumb" className="mb-2">
			<ol className="flex flex-wrap items-center gap-1 text-footnote text-moss">
				{trail.map((crumb) => (
					<li key={crumb.label} className="flex items-center gap-1">
						<Link
							{...crumb.link}
							className="text-ink underline underline-offset-2"
						>
							{crumb.label}
						</Link>
						<ChevronRight aria-hidden className="size-3.5" />
					</li>
				))}
				<li aria-current="page" className="min-w-0 truncate">
					{current}
				</li>
			</ol>
		</nav>
	);
}
