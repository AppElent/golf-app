import { createFileRoute } from "@tanstack/react-router";
import { LiveRoundPage } from "../components/live/round/LiveRound";

/** A round's live link (APP-1249). Public: read-only, by token alone. */
export const Route = createFileRoute("/r/$token")({
	head: () => ({
		meta: [
			{ title: "Live · Fairway" },
			// The token is the only key to the round: keep the page out of
			// search results and its address out of other sites' logs.
			{ name: "robots", content: "noindex, nofollow" },
			{ name: "referrer", content: "no-referrer" },
		],
	}),
	component: LiveRoundRoute,
});

function LiveRoundRoute() {
	const { token } = Route.useParams();
	return <LiveRoundPage token={token} />;
}
