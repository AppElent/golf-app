import { spacing } from "../../../theme";

/**
 * Where the play HUD's layers sit, as offsets from the safe top and bottom
 * edges. They stack by hand over the canvas, so they live in one place.
 */
export const hudLayout = {
	/** From the screen's edge to the bars. */
	gutter: 12,
	/** Height of the top and bottom bars' main controls. */
	barHeight: 48,
	reminderHeight: 48,
	/** Keep the moving aim ring in reach on short simulation screens. */
	reminderCameraInset: 12,
	/** The round buttons beside them. */
	button: 44,
	/** The hole title with a notice in it, at the default and at large text. */
	titleWithNotice: 68,
	titleWithNoticeLarge: 78,
	/** Of those, the part above the notice. */
	titleAboveNotice: 46,
	titleAboveNoticeLarge: 52,
	/** Right below the top bar: the simulation banner. */
	bannerTop: 56,
	bannerHeight: 40,
	/** The column of targets on the left. */
	railLeft: 8,
	railWidth: 80,
	railWidthLarge: 100,
	/** Between the column, the hole, the reset button and the bars. */
	gap: 8,
	/** The club tray and next-tee offer, just above the bottom bar. */
	trayBottom: 58,
	/** Height of the OpenStreetMap credit, under the bottom bar. */
	credit: 14,
	/** The simulation controls' two rows, above the bottom bar. */
	simulationPanel: 100,
	noMapTop: 112,
	/** Where the green view's map starts: right below a plain title. */
	greenViewTop: 52,
	greenViewBelowBanner: 96,
} as const;

/** Where the top bar starts. */
export const hudTopEdge = ({ top }: { top: number }) => top + spacing.sm;

/** How far the bottom bar stays off the screen's edge. */
export const hudBottomEdge = ({ bottom }: { bottom: number }) =>
	Math.max(bottom, spacing.md);

/** Text so large that the rail takes its wider form. */
export const isLargeHudText = (fontScale: number) => fontScale > 1.15;

/** Points from each edge of the screen. */
export interface EdgeInsets {
	top: number;
	bottom: number;
	left: number;
	right: number;
}

/**
 * The play screen around the map. It always keeps room for the tall title, so
 * the column and the hole stay put when a notice comes or goes.
 */
export function playLayout(
	safeArea: { top: number; bottom: number },
	{
		largeText,
		simulated,
		greenView,
		reminder = false,
	}: {
		largeText: boolean;
		simulated: boolean;
		greenView: boolean;
		reminder?: boolean;
	},
) {
	const { gap } = hudLayout;
	const top = hudTopEdge(safeArea);
	const barBottom = hudBottomEdge(safeArea);
	const titleBottom =
		top +
		(simulated
			? hudLayout.bannerTop + hudLayout.bannerHeight
			: largeText
				? hudLayout.titleWithNoticeLarge
				: hudLayout.titleWithNotice);
	// A reminder sits beside the distance column, never shortening it.
	const reminderTop = titleBottom + gap;
	const coverTop = reminder
		? reminderTop + hudLayout.reminderHeight
		: titleBottom;
	const panel = simulated ? hudLayout.simulationPanel : 0;
	const bottom = barBottom + panel + hudLayout.barHeight + gap;
	const railWidth = largeText ? hudLayout.railWidthLarge : hudLayout.railWidth;
	const railRight = hudLayout.railLeft + railWidth;
	const frame: EdgeInsets = greenView
		? {
				top: reminder
					? coverTop + gap
					: top +
						(simulated
							? hudLayout.greenViewBelowBanner
							: hudLayout.greenViewTop),
				bottom,
				left: 0,
				right: 0,
			}
		: {
				top: coverTop + gap + (reminder ? hudLayout.reminderCameraInset : 0),
				bottom,
				left: railRight + gap,
				right: gap,
			};
	return {
		top,
		barBottom,
		reminderTop,
		/** The column of targets, and VoiceOver's map beside it. */
		rail: { top: titleBottom + gap, bottom, width: railWidth },
		besideRail: railRight + gap,
		/** The map is framed inside this. */
		frame,
		/** What lies over the map: the ring stays clear of it. */
		cover: { top: coverTop, bottom, left: greenView ? 0 : railRight },
		/** Clear of the hole, the reset button and the map's own legal link. */
		creditBottom: Math.max(barBottom - hudLayout.credit, 0),
		/** The lowest edge of the club tray and the next-tee offer. */
		trayBottom: barBottom + panel + hudLayout.trayBottom,
	};
}

/**
 * Centre of the reset button on a `width` × `height` map framed by `frame`:
 * right above Mark shot.
 */
export const resetSpot = (
	{ width, height }: { width: number; height: number },
	frame: EdgeInsets,
) => ({
	x: width - hudLayout.gutter - hudLayout.button / 2,
	y: height - frame.bottom - hudLayout.button / 2,
	radius: hudLayout.button / 2,
});
