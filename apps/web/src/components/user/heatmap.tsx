import type { Heatmap } from "@/lib/types";
import { cn } from "@/lib/utils";

export function HeatmapGrid({
  heatmap,
  selectedDayIndex,
  className,
}: {
  heatmap: Heatmap;
  selectedDayIndex?: number;
  className?: string;
}) {
  const max = Math.max(...heatmap.values.flat());

  return (
    <div className={cn("rounded-2xl border border-line bg-cream/60 p-3", className)}>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-semibold text-ink">When it&apos;s usually busy</p>
        <div className="flex items-center gap-1 text-[10px] text-muted">
          <span>Quiet</span>
          <span className="h-2.5 w-3 rounded-sm bg-coral/15" />
          <span className="h-2.5 w-3 rounded-sm bg-coral/45" />
          <span className="h-2.5 w-3 rounded-sm bg-coral/85" />
          <span>Busy</span>
        </div>
      </div>

      <div className="grid grid-cols-[2.1rem_repeat(9,1fr)] gap-1">
        <div />
        {heatmap.hours.map((hour) => (
          <div key={hour} className="pb-0.5 text-center text-[9px] font-medium text-muted">
            {hour > 12 ? hour - 12 : hour}
          </div>
        ))}
        {heatmap.days.map((day, dayIndex) => (
          <div key={day} className="contents">
            <div
              className={cn(
                "flex items-center text-[10px] font-semibold",
                selectedDayIndex === dayIndex ? "text-coral" : "text-muted"
              )}
            >
              {day}
            </div>
            {heatmap.values[dayIndex].map((value, hourIndex) => {
              const intensity = value / max;
              return (
                <div
                  key={`${day}-${heatmap.hours[hourIndex]}`}
                  title={`${day} ${heatmap.hours[hourIndex]}:00 · ${value}% busy`}
                  className={cn(
                    "h-5 rounded-[5px] transition-transform",
                    selectedDayIndex === dayIndex && "ring-1 ring-coral/50 ring-offset-1 ring-offset-cream"
                  )}
                  style={{
                    backgroundColor: `rgba(228, 87, 61, ${0.1 + intensity * 0.8})`,
                  }}
                />
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
