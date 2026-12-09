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
	/** The round buttons beside them. */
	button: 44,
	/** Right below the top bar: the simulation banner. */
	bannerTop: 56,
	bannerHeight: 40,
	/** Game standing, status and reset, stacked; lower under the banner. */
	noticesTop: 60,
	noticesBelowBanner: 104,
	/** The rail of targets on the left. */
	railLeft: 8,
	railTop: 62,
	railWidth: 80,
	railWidthLarge: 100,
	/** Where the space right of the rail starts. */
	besideRail: 96,
	/** The club tray and next-tee offer, just above the bottom bar. */
	trayBottom: 58,
	/** The simulation controls' two rows, above the bottom bar. */
	simulationPanel: 100,
	/** VoiceOver's map element, below where the notices usually end. */
	mapAccessTop: 96,
	noMapTop: 112,
	canvasTop: 52,
	canvasBottom: 56,
	/** How close the target ring's centre comes to the bars. */
	ringTop: 54,
	ringBottom: 60,
} as const;

/** Where the top bar starts. */
export const hudTopEdge = ({ top }: { top: number }) => top + spacing.sm;

/** How far the bottom bar stays off the screen's edge. */
export const hudBottomEdge = ({ bottom }: { bottom: number }) =>
	Math.max(bottom, spacing.md);

/** Text so large that the rail takes its wider form. */
export const isLargeHudText = (fontScale: number) => fontScale > 1.15;
