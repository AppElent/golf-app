import { Check } from "lucide-react";
import { useId } from "react";

/** Controls shared by the new-course form and the scorecard editor. */

export const PRIMARY_BUTTON =
	"rounded-full bg-pine-fill px-5 py-2.5 font-display text-label font-bold text-cream disabled:opacity-40";

/** The field's edge: red with a ring when it breaks a rule. */
export function fieldClass(invalid: boolean): string {
	return invalid ? "!border-flag-ink ring-1 ring-flag-ink" : "";
}

export function FieldLabel({
	children,
	htmlFor,
	id,
	as = "label",
}: {
	children: React.ReactNode;
	htmlFor?: string;
	id?: string;
	as?: "label" | "p";
}) {
	const className =
		"block text-caption font-semibold uppercase tracking-wide text-moss";
	return as === "label" ? (
		<label htmlFor={htmlFor} id={id} className={className}>
			{children}
		</label>
	) : (
		<p id={id} className={className}>
			{children}
		</p>
	);
}

export function FieldError({
	id,
	message,
}: {
	id: string;
	message: string | undefined;
}) {
	if (!message) return null;
	return (
		<p id={id} className="mt-1 text-footnote font-semibold text-flag-ink">
			{message}
		</p>
	);
}

/** Two or three exclusive choices, as radio buttons drawn as a pill. */
export function Segmented<T extends string | number>({
	labelledBy,
	value,
	onChange,
	options,
}: {
	labelledBy: string;
	value: T;
	onChange: (value: T) => void;
	options: ReadonlyArray<{ value: T; label: string }>;
}) {
	const name = useId();
	return (
		<div
			role="radiogroup"
			aria-labelledby={labelledBy}
			className="mt-1 inline-flex rounded-full border border-control-line p-0.5"
		>
			{options.map((option) => {
				const selected = option.value === value;
				return (
					<label
						key={String(option.value)}
						className={`cursor-pointer rounded-full px-5 py-2 font-display text-label font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-live ${
							selected ? "bg-live text-white" : "text-ink"
						}`}
					>
						<input
							type="radio"
							name={name}
							className="sr-only"
							checked={selected}
							onChange={() => onChange(option.value)}
						/>
						{option.label}
					</label>
				);
			})}
		</div>
	);
}

export function CheckboxRow({
	checked,
	onChange,
	label,
	hint,
	disabled,
	className = "",
}: {
	checked: boolean;
	onChange: (checked: boolean) => void;
	label: string;
	hint?: string;
	disabled?: boolean;
	className?: string;
}) {
	const labelId = useId();
	const hintId = useId();
	return (
		<label className={`flex cursor-pointer items-start gap-3 ${className}`}>
			<input
				type="checkbox"
				checked={checked}
				disabled={disabled}
				aria-labelledby={labelId}
				aria-describedby={hint ? hintId : undefined}
				onChange={(e) => onChange(e.target.checked)}
				className="peer sr-only"
			/>
			<span
				aria-hidden
				className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border peer-focus-visible:outline-2 peer-focus-visible:outline-live ${
					checked
						? "border-live bg-live text-white"
						: "border-control-line bg-field"
				}`}
			>
				{checked ? <Check className="size-3.5" strokeWidth={3} /> : null}
			</span>
			<span>
				<span
					id={labelId}
					className="block text-callout font-semibold text-ink"
				>
					{label}
				</span>
				{hint ? (
					<span id={hintId} className="mt-0.5 block text-footnote text-moss">
						{hint}
					</span>
				) : null}
			</span>
		</label>
	);
}
