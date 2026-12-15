import type { ClubKind } from "@fairway/core/club-kind";
import Svg, {
	Circle,
	Defs,
	LinearGradient,
	Path,
	Stop,
} from "react-native-svg";
import { useTokens } from "../../../theme";

// Original Fairway artwork from designs/profile/club-pictures_final.html.
const heads = {
	driver: {
		path: "M17 33 Q19 38 29 36 C48 30 66 40 65 54 Q64 69 44 69 Q24 66 17 51Z",
		details: (
			<>
				<Path
					fill="url(#metal)"
					d="M20 49Q41 42 63 49Q68 69 42 67Q25 64 20 49Z"
				/>
				<Path
					d="M26 52Q43 48 60 52M30 56Q44 53 59 56M35 60L56 60"
					stroke="#435259"
					fill="none"
					strokeWidth="2"
				/>
			</>
		),
	},
	wood: {
		path: "M17 39 Q20 45 30 42 C45 38 63 42 64 54 Q63 66 45 66 Q26 64 17 53Z",
		details: (
			<>
				<Path d="M20 53Q41 47 63 53L59 61Q33 69 20 53" fill="url(#metal)" />
				<Path d="M29 55H56M34 59H53" stroke="#485960" strokeWidth="2" />
			</>
		),
	},
	hybrid: {
		path: "M17 38 L24 44 L46 40 Q58 39 60 49 L60 59 Q57 66 41 65 L21 59 L17 53Z",
		details: (
			<>
				<Path d="M22 49L53 44L58 48L55 60L34 61Z" fill="url(#metal)" />
				<Path d="M29 52L54 49L49 56L36 58Z" fill="#263941" />
			</>
		),
	},
	iron: {
		path: "M16 33 L23 43 L56 31 Q64 30 63 38 L59 59 Q58 65 49 65 L24 62 L16 52Z",
		details: (
			<>
				<Path d="M24 49L58 36L55 55L29 57Z" fill="#35464e" />
				<Path d="M26 52L56 43L53 51L32 55Z" fill="url(#metal)" />
				<Path d="M24 59L55 60" stroke="#f8ffff" strokeWidth="3" />
			</>
		),
	},
	wedge: {
		path: "M16 32 L23 45 L50 24 Q60 17 62 30 L61 54 Q60 66 47 67 L24 63 L16 53Z",
		details: (
			<>
				<Path
					d="M26 48L55 28M28 52L56 33M30 56L56 39M33 59L56 45M41 60L55 51"
					stroke="#46585f"
					strokeWidth="2.2"
				/>
			</>
		),
	},
	putter: {
		path: "M16 42 L23 47 L59 43 L66 49 L65 61 L27 67 L12 61 L12 51 L16 49Z",
		details: (
			<>
				<Path d="M14 52L54 48L64 51L26 57Z" fill="url(#metal)" />
				<Path d="M27 58L64 52L63 60L27 65Z" fill="#52636a" />
				<Path d="M34 49L42 54" stroke="#fff" strokeWidth="3" />
			</>
		),
	},
};

export function ClubPicture({ kind }: { kind: ClubKind }) {
	const outline = useTokens().textMuted;
	return (
		<Svg
			width={44}
			height={44}
			viewBox="0 0 72 72"
			pointerEvents="none"
			accessible={false}
		>
			<Defs>
				<LinearGradient id="metal" x2="95%" y2="38%">
					<Stop offset="0" stopColor="#45585e" />
					<Stop offset="0.24" stopColor="#eaf3f7" />
					<Stop offset="0.48" stopColor="#8d9ea8" />
					<Stop offset="0.73" stopColor="#f8ffff" />
					<Stop offset="1" stopColor="#72838d" />
				</LinearGradient>
				<LinearGradient id="graphite" x2="30%" y2="100%">
					<Stop offset="0" stopColor="#81949b" />
					<Stop offset="0.45" stopColor="#26343c" />
					<Stop offset="1" stopColor="#0b141a" />
				</LinearGradient>
			</Defs>
			{kind === "other" ? (
				<>
					<Path d="M23 45H49L40 53L37 68H35L32 53Z" fill={outline} />
					<Circle
						cx="36"
						cy="27"
						r="19"
						fill="url(#metal)"
						stroke={outline}
						strokeWidth="2"
					/>
					<Circle cx="34" cy="25" r="16" fill="#f3f6f7" />
					<Path
						d="M28 28h1m6 5h1m5-7h1m-13-7h1m7-3h1"
						stroke="#a1b0b6"
						strokeWidth="4"
						strokeLinecap="round"
					/>
				</>
			) : (
				<>
					<Path d="M6 4L18 44" stroke={outline} strokeWidth="7" />
					<Path d="M6 4L18 44" stroke="#c8d6dd" strokeWidth="3" />
					<Path d="M14 30L20 48" stroke="#3b5059" strokeWidth="9" />
					<Path d="M14 31L17 39" stroke="#46b97c" strokeWidth="8" />
					<Path
						d={heads[kind].path}
						fill={
							kind === "iron" || kind === "wedge"
								? "url(#metal)"
								: "url(#graphite)"
						}
						stroke={outline}
						strokeWidth="1.7"
					/>
					{heads[kind].details}
				</>
			)}
		</Svg>
	);
}
