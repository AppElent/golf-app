import {
	type WhatsNewRelease,
	type WhatsNewScreenshot,
	whatsNewDate,
} from "@fairway/core/whats-new";

/** The web is English-only (i18n: not yet migrated). */
const LOCALE = "en";

export function releaseDate(date: string): string {
	return whatsNewDate(date).toLocaleDateString("en-GB", {
		day: "numeric",
		month: "long",
		year: "numeric",
	});
}

/** "Version 1.1.0", or "On the web" for a web-only release. */
export function releaseName(release: WhatsNewRelease): string {
	return release.version ? `Version ${release.version}` : "On the web";
}

/** A release's updates, newest first, each under its date. */
export function ReleaseUpdates({ release }: { release: WhatsNewRelease }) {
	return (
		<div className="divide-y divide-card-line">
			{release.updates.map((update, i) => (
				<div
					// biome-ignore lint/suspicious/noArrayIndexKey: feed entries are positional and never reorder; text may repeat
					key={i}
					className="space-y-4 py-4 first:pt-0 last:pb-0"
				>
					<h3 className="text-label font-semibold text-moss">
						{releaseDate(update.date)}
					</h3>
					{update.new.map((item, j) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: feed entries are positional and never reorder; text may repeat
						<div key={j}>
							<h4 className="font-display text-body font-semibold text-ink">
								{item.title[LOCALE]}
							</h4>
							<p className="mt-1 text-callout text-moss">{item.body[LOCALE]}</p>
							{item.screenshots.length > 0 ? (
								<div className="mt-3 flex items-start gap-2">
									{item.screenshots.map((shot) => (
										<Screenshot key={shot.url} shot={shot} />
									))}
								</div>
							) : null}
						</div>
					))}
					{update.fixed.length > 0 ? (
						<div>
							<h4 className="font-display text-body font-semibold text-ink">
								Fixed
							</h4>
							<ul className="mt-1 list-disc space-y-1 pl-5 text-callout text-moss">
								{update.fixed.map((line, k) => (
									// biome-ignore lint/suspicious/noArrayIndexKey: feed entries are positional and never reorder; text may repeat
									<li key={k}>{line[LOCALE]}</li>
								))}
							</ul>
						</div>
					) : null}
				</div>
			))}
		</div>
	);
}

/** The feed's width and height reserve the space before the image loads. */
function Screenshot({ shot }: { shot: WhatsNewScreenshot }) {
	return (
		<img
			src={shot.url}
			width={shot.width}
			height={shot.height}
			alt={shot.alt[LOCALE]}
			loading="lazy"
			decoding="async"
			className="h-auto min-w-0 flex-1 rounded-xl bg-surface"
			style={{ aspectRatio: `${shot.width} / ${shot.height}` }}
		/>
	);
}
