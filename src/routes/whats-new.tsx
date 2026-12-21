import {
	listedReleases,
	runningRelease,
	WHATS_NEW_PAGE,
	type WhatsNewFeed,
} from "@fairway/core/whats-new";
import { createFileRoute } from "@tanstack/react-router";
import { SURFACE } from "../components/classes";
import { Page, PageTitle } from "../components/Page";
import {
	ReleaseUpdates,
	releaseName,
} from "../components/whats-new/ReleaseView";
import { useWhatsNew, WEB_READER } from "../components/whats-new/use-whats-new";

export const Route = createFileRoute("/whats-new")({
	component: WhatsNewScreen,
});

/** Fairway's releases from appelent.nl's feed, newest first (APP-1955). */
function WhatsNewScreen() {
	const state = useWhatsNew();
	return (
		<Page>
			<PageTitle>What's new</PageTitle>
			{state.status === "loading" ? (
				<p className="mt-4 text-label text-stone">Loading…</p>
			) : state.status === "failed" ? (
				<p className="mt-4 text-label text-moss">
					Can't load what's new right now. Read it on{" "}
					<a href={WHATS_NEW_PAGE.en} className="font-semibold underline">
						appelent.nl
					</a>
					.
				</p>
			) : (
				<Releases feed={state.feed} />
			)}
		</Page>
	);
}

function Releases({ feed }: { feed: WhatsNewFeed }) {
	const running = runningRelease(feed, WEB_READER);
	const releases = listedReleases(feed, WEB_READER);
	return (
		<>
			{releases.length === 0 ? (
				<p className="mt-4 text-label text-stone">Nothing to show yet.</p>
			) : null}
			{releases.map((release) => (
				<section key={release.id} className="mt-6">
					<h2 className="font-display text-sm font-semibold uppercase tracking-wide text-moss">
						{releaseName(release)}
						{release === running ? " · On the web now" : ""}
					</h2>
					<div className={`mt-3 rounded-2xl border p-4 ${SURFACE}`}>
						<ReleaseUpdates release={release} />
					</div>
				</section>
			))}
			<p className="mt-6 text-label">
				<a href={feed.page.en} className="font-semibold underline">
					All changes on appelent.nl
				</a>
			</p>
		</>
	);
}
