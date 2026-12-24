import { normalizeCode } from "@fairway/core/competition";
import { createFileRoute } from "@tanstack/react-router";
import { LiveBoard } from "../components/live/LiveBoard";
import { NotFound } from "../components/live/LiveShell";

/** A competition's live leaderboard (APP-1731). Public. */
export const Route = createFileRoute("/live/$code/")({
	head: () => ({ meta: [{ title: "Live · Fairway" }] }),
	component: BoardScreen,
});

function BoardScreen() {
	const { code } = Route.useParams();
	const normal = normalizeCode(code);
	return normal ? <LiveBoard code={normal} /> : <NotFound initial={code} />;
}
