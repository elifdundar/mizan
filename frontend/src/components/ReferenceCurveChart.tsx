import { useState } from "react";
import {
  Area,
  ComposedChart,
  CartesianGrid,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { CurvePoint, JointAverage } from "../types";

interface ReferenceCurveChartProps {
  curves: Record<string, CurvePoint[]>;
  jointAverages: Record<string, JointAverage>;
  referenceType: "standart" | "kisisel";
}

export function ReferenceCurveChart({
  curves,
  jointAverages,
  referenceType,
}: ReferenceCurveChartProps) {
  const keys = Object.keys(curves);
  const [selectedJoint, setSelectedJoint] = useState<string>(keys[0] || "dirsek");
  const activeKey = curves[selectedJoint] ? selectedJoint : keys[0];
  const data = (curves[activeKey] || []).map((pt) => ({
    ...pt,
    corridor_band: [pt.corridor_low, pt.corridor_high] as [number, number],
  }));

  return (
    <div className="mizan-card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#58cd78]">
            DTW ZAMAN HİZALAMALI EĞRİ KARŞILAŞTIRMASI
          </div>
          <h3 className="text-base font-bold text-[#f4f5f8]">
            İdeal Yeşil Koridor vs Ölçülen Hareket ({referenceType === "kisisel" ? "Kişisel İmza" : "Standart Referans"})
          </h3>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {keys.map((k) => {
            const label = jointAverages[k]?.label || k;
            return (
              <button
                key={k}
                type="button"
                onClick={() => setSelectedJoint(k)}
                className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                  activeKey === k
                    ? "bg-[#d3fa3c] text-[#131809]"
                    : "border border-[#2f3540] bg-[#1c212b] text-[#acb1bb] hover:text-[#f4f5f8]"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="h-[260px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
            <CartesianGrid stroke="#2f3540" strokeDasharray="3 3" />
            <XAxis
              dataKey="phase"
              stroke="#acb1bb"
              fontSize={11}
              tickFormatter={(v) => `%${v}`}
            />
            <YAxis stroke="#acb1bb" fontSize={11} unit="°" domain={["auto", "auto"]} />
            <Tooltip
              contentStyle={{
                backgroundColor: "#161a22",
                border: "1px solid #2f3540",
                borderRadius: "12px",
                color: "#f4f5f8",
                fontSize: "12px",
              }}
              labelFormatter={(v) => `Hareket Fazı: %${v}`}
            />
            <Area
              type="monotone"
              dataKey="corridor_high"
              stroke="none"
              fill="#58cd78"
              fillOpacity={0.14}
              name="İdeal Üst Sınır"
            />
            <Area
              type="monotone"
              dataKey="corridor_low"
              stroke="none"
              fill="#0c0e14"
              fillOpacity={0.85}
              name="İdeal Alt Sınır"
            />
            <Line
              type="monotone"
              dataKey="reference"
              stroke="#58cd78"
              strokeWidth={2}
              strokeDasharray="5 4"
              dot={false}
              name="Referans Eğri"
            />
            <Line
              type="monotone"
              dataKey="measured"
              stroke="#f75d59"
              strokeWidth={3}
              dot={{ r: 2.5, fill: "#f75d59" }}
              name="Ölçülen Hareket"
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-5 text-xs text-[#acb1bb]">
        <span className="flex items-center gap-2">
          <span className="inline-block h-2.5 w-4 rounded bg-[#58cd78]/35 border border-[#58cd78]" />
          Yeşil Koridor (Hedef ±Tolerans)
        </span>
        <span className="flex items-center gap-2">
          <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-[#58cd78]" />
          Referans Eğri
        </span>
        <span className="flex items-center gap-2">
          <span className="inline-block h-0.5 w-4 bg-[#f75d59]" />
          Ölçülen Hareket (Tek Euro Filtreli)
        </span>
      </div>
    </div>
  );
}
