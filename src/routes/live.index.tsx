import { normalizeCode } from "@fairway/core/competition";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { CodeEntry } from "../components/live/LiveShell";

/** Type a competition's code (APP-1731). Public. `?code=` is the form's
 *  submit before the page's script has loaded. */
export const Route = createFileRoute("/live/")({
	head: () => ({ meta: [{ title: "Live · Fairway" }] }),
	validateSearch: (search: Record<string, unknown>): { code?: string } =>
		typeof search.code === "string" ? { code: search.code } : {},
	beforeLoad: ({ search }) => {
		const code = search.code ? normalizeCode(search.code) : null;
		if (code) throw redirect({ to: "/live/$code", params: { code } });
	},
	component: CodeEntry,
});
