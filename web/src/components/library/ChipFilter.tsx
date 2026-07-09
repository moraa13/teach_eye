type ChipOption = {
  label: string;
  value: string;
};

type Props = {
  options: ChipOption[];
  value: string | null;
  onChange: (value: string | null) => void;
  allLabel?: string;
  colorMap?: Record<string, string>;
};

export default function ChipFilter({
  options,
  value,
  onChange,
  allLabel = "Все",
  colorMap,
}: Props) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <button
        onClick={() => onChange(null)}
        className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
          value === null
            ? "bg-brand-500 text-white border-brand-500"
            : "border-surface-200 text-surface-700 hover:border-brand-400"
        }`}
      >
        {allLabel}
      </button>
      {options.map((opt) => {
        const active = value === opt.value;
        const colorClass = colorMap?.[opt.value];
        return (
          <button
            key={opt.value}
            onClick={() => onChange(opt.value)}
            className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
              active
                ? colorClass
                  ? `${colorClass} border-transparent`
                  : "bg-brand-500 text-white border-brand-500"
                : "border-surface-200 text-surface-700 hover:border-brand-400"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
