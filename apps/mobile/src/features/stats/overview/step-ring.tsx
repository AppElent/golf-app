import Svg, { Path } from "react-native-svg";

const SIZE = 48;
const STROKE = 5;
/** Gap between two steps, in degrees of the circle. */
const GAP = 14;

/** A point on the ring, `deg` clockwise from 12 o'clock. */
function point(deg: number) {
	const r = (SIZE - STROKE) / 2;
	const rad = ((deg - 90) * Math.PI) / 180;
	return {
		x: SIZE / 2 + r * Math.cos(rad),
		y: SIZE / 2 + r * Math.sin(rad),
	};
}

function arc(from: number, to: number) {
	const r = (SIZE - STROKE) / 2;
	const a = point(from);
	const b = point(to);
	const large = to - from > 180 ? 1 : 0;
	return `M${a.x.toFixed(2)} ${a.y.toFixed(2)} A${r} ${r} 0 ${large} 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
}

/** A ring split into `steps` arcs, the first `done` filled. */
export function StepRing({
	steps,
	done,
	color,
	track,
	label,
}: {
	steps: number;
	done: number;
	color: string;
	track: string;
	label: string;
}) {
	const span = 360 / steps;
	return (
		<Svg
			width={SIZE}
			height={SIZE}
			accessibilityRole="image"
			accessibilityLabel={label}
		>
			{Array.from({ length: steps }, (_, i) => (
				<Path
					// biome-ignore lint/suspicious/noArrayIndexKey: steps are positional
					key={i}
					d={arc(i * span + GAP / 2, (i + 1) * span - GAP / 2)}
					stroke={i < done ? color : track}
					strokeWidth={STROKE}
					strokeLinecap="round"
					fill="none"
				/>
			))}
		</Svg>
	);
}
