import {
	releaseToAnnounce,
	seenReleaseKey,
	type WhatsNewRelease,
} from "@fairway/core/whats-new";
import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ReleaseUpdates, releaseName } from "./ReleaseView";
import { loadWhatsNew, readSeen, WEB_READER, writeSeen } from "./use-whats-new";

/**
 * The release the web runs, shown once after it changes (APP-1955). Marked
 * seen as it opens, so a reload does not bring it back. Offline, or with
 * storage blocked, it shows nothing.
 */
export function WhatsNewNotice() {
	const [release, setRelease] = useState<WhatsNewRelease | null>(null);
	const dialog = useRef<HTMLDialogElement>(null);
	const onListPage = useRouterState({
		select: (state) => state.location.pathname.startsWith("/whats-new"),
	});

	useEffect(() => {
		if (onListPage) return;
		let live = true;
		void loadWhatsNew().then((feed) => {
			if (!live || !feed) return;
			const next = releaseToAnnounce(feed, WEB_READER, readSeen());
			if (next && writeSeen(seenReleaseKey(next))) setRelease(next);
		});
		return () => {
			live = false;
		};
	}, [onListPage]);

	useEffect(() => {
		const el = dialog.current;
		if (!release || !el || el.open) return;
		el.showModal?.();
		// showModal focuses "Got it" at the bottom; start reading at the top.
		el.scrollTop = 0;
	}, [release]);

	if (!release) return null;
	const close = () => {
		dialog.current?.close();
		setRelease(null);
	};
	return (
		<dialog
			ref={dialog}
			aria-labelledby="whats-new-title"
			onClose={() => setRelease(null)}
			className="m-auto max-h-[85dvh] w-[calc(100%-2.5rem)] max-w-[390px] overflow-y-auto rounded-2xl border border-card-line bg-canvas p-5 text-ink backdrop:bg-black/50"
		>
			<p className="text-label font-semibold text-moss">
				{releaseName(release)}
			</p>
			<h2
				id="whats-new-title"
				className="mt-1 font-display text-title-sm font-bold tracking-tight"
			>
				New in Fairway
			</h2>
			<div className="mt-4">
				<ReleaseUpdates release={release} />
			</div>
			<div className="mt-5 flex flex-col gap-2">
				<button
					type="button"
					onClick={close}
					className="w-full rounded-full bg-pine-fill px-6 py-3 font-display font-bold text-cream"
				>
					Got it
				</button>
				<Link
					to="/whats-new"
					onClick={close}
					className="py-2 text-center text-label font-semibold"
				>
					See all releases
				</Link>
			</div>
		</dialog>
	);
}
