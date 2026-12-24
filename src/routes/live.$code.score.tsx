import { normalizeCode } from "@fairway/core/competition";
import { createFileRoute } from "@tanstack/react-router";
import { LiveScore } from "../components/live/LiveScore";
import { NotFound } from "../components/live/LiveShell";

/** Sign up a flight and keep its card (APP-1731). Public; the flight key
 *  arrives in the link's fragment, never in the path or query. */
export const Route = createFileRoute("/live/$code/score")({
	head: () => ({
		meta: [
			{ title: "Score · Fairway" },
			{ name: "referrer", content: "no-referrer" },
		],
	}),
	validateSearch: (search: Record<string, unknown>): { new?: true } =>
		search.new === true || search.new === "true" ? { new: true } : {},
	component: ScoreScreen,
});

function ScoreScreen() {
	const { code } = Route.useParams();
	const search = Route.useSearch();
	const normal = normalizeCode(code);
	return normal ? (
		<LiveScore code={normal} fresh={search.new === true} />
	) : (
		<NotFound initial={code} />
	);
}
