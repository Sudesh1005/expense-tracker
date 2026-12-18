import { formatMoney, formatMoneyShort } from '../lib/format';

export interface Slice {
  label: string;
  value: number;
  color: string;
}

export function Donut({ data, total }: { data: Slice[]; total: number }) {
  const R = 60;
  const C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <svg viewBox="0 0 160 160" className="donut" role="img" aria-label="Spending by category">
      <circle cx="80" cy="80" r={R} fill="none" stroke="var(--track)" strokeWidth="22" />
      {total > 0 &&
        data.map((d) => {
          const len = (d.value / total) * C;
          const el = (
            <circle
              key={d.label}
              cx="80"
              cy="80"
              r={R}
              fill="none"
              stroke={d.color}
              strokeWidth="22"
              strokeDasharray={`${len} ${C - len}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 80 80)"
            >
              <title>{`${d.label}: ${formatMoney(d.value)}`}</title>
            </circle>
          );
          offset += len;
          return el;
        })}
      <text x="80" y="76" textAnchor="middle" className="donut-label">
        Total
      </text>
      <text x="80" y="96" textAnchor="middle" className="donut-value">
        {formatMoneyShort(total)}
      </text>
    </svg>
  );
}

export function Bars({
  data,
  labelEvery = 1,
  highlightLast = false,
}: {
  data: { label: string; value: number }[];
  labelEvery?: number;
  highlightLast?: boolean;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="bars">
      <div className="bars-plot">
        {data.map((d, i) => (
          <div key={d.label + i} className="bar-col" title={`${d.label}: ${formatMoney(d.value)}`}>
            <div
              className={'bar' + (highlightLast && i === data.length - 1 ? ' hl' : '')}
              style={{ height: `${(d.value / max) * 100}%` }}
            />
          </div>
        ))}
      </div>
      <div className="bars-axis">
        {data.map((d, i) => (
          <span key={d.label + i}>{i % labelEvery === 0 ? d.label : ''}</span>
        ))}
      </div>
    </div>
  );
}
