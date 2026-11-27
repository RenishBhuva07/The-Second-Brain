import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Scatter, ScatterChart, Area, AreaChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts';

export type ChartType = 'bar' | 'line' | 'area' | 'pie' | 'scatter';

export interface ChartSeries {
  key: string;
  label?: string;
  color?: string;
}

export interface ChartBlockProps {
  type: ChartType;
  title: string;
  description?: string;
  data: Record<string, string | number>[];
  xKey: string;
  series: ChartSeries[];
  xLabel?: string;
  yLabel?: string;
  note?: string;
}

const PALETTE = ['#8067F5', '#3BA7D9', '#20A779', '#E8A43A', '#E56A79'];
const AXIS_TICK = { fill: 'rgb(var(--color-muted))', fontSize: 12 };
const TOOLTIP_STYLE = {
  background: 'rgb(var(--color-surface))',
  border: '1px solid rgb(var(--color-line))',
  borderRadius: 12,
  color: 'rgb(var(--color-ink))',
  fontSize: 13,
};

function seriesColor(series: ChartSeries, index: number): string {
  return series.color ?? PALETTE[index % PALETTE.length];
}

function renderChart(props: ChartBlockProps) {
  const { type, data, xKey, series, xLabel, yLabel } = props;
  const primary = series[0];
  const primaryColor = seriesColor(primary, 0);
  const grid = <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--color-line))" vertical={false} />;
  const axes = (
    <>
      <XAxis dataKey={xKey} tick={AXIS_TICK} tickLine={false} axisLine={false} label={xLabel ? { value: xLabel, position: 'insideBottom', offset: -4, fill: 'rgb(var(--color-muted))', fontSize: 12 } : undefined} />
      <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} label={yLabel ? { value: yLabel, angle: -90, position: 'insideLeft', fill: 'rgb(var(--color-muted))', fontSize: 12 } : undefined} />
      <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'rgb(var(--color-accent) / 0.06)' }} />
      {series.length > 1 && <Legend wrapperStyle={{ fontSize: 13 }} />}
    </>
  );

  switch (type) {
    case 'bar':
      return (
        <BarChart data={data} margin={{ top: 8, right: 16, bottom: 16, left: 0 }}>
          {grid}
          {axes}
          {series.map((item, index) => (
            <Bar key={item.key} dataKey={item.key} name={item.label ?? item.key} fill={seriesColor(item, index)} radius={[6, 6, 0, 0]} />
          ))}
        </BarChart>
      );
    case 'line':
      return (
        <LineChart data={data} margin={{ top: 8, right: 16, bottom: 16, left: 0 }}>
          {grid}
          {axes}
          {series.map((item, index) => (
            <Line key={item.key} type="monotone" dataKey={item.key} name={item.label ?? item.key} stroke={seriesColor(item, index)} strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} />
          ))}
        </LineChart>
      );
    case 'area':
      return (
        <AreaChart data={data} margin={{ top: 8, right: 16, bottom: 16, left: 0 }}>
          {grid}
          {axes}
          {series.map((item, index) => (
            <Area key={item.key} type="monotone" dataKey={item.key} name={item.label ?? item.key} stroke={seriesColor(item, index)} fill={seriesColor(item, index)} fillOpacity={0.18} strokeWidth={2.5} />
          ))}
        </AreaChart>
      );
    case 'pie':
      return (
        <PieChart>
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Legend wrapperStyle={{ fontSize: 13 }} />
          <Pie data={data} dataKey={primary.key} nameKey={xKey} innerRadius="45%" outerRadius="80%" paddingAngle={2} stroke="none">
            {data.map((_, index) => (
              <Cell key={index} fill={PALETTE[index % PALETTE.length]} />
            ))}
          </Pie>
        </PieChart>
      );
    case 'scatter':
      return (
        <ScatterChart margin={{ top: 8, right: 16, bottom: 16, left: 0 }}>
          {grid}
          <XAxis type="number" dataKey={xKey} name={xLabel ?? xKey} tick={AXIS_TICK} tickLine={false} axisLine={false} />
          <YAxis type="number" dataKey={primary.key} name={yLabel ?? primary.key} tick={AXIS_TICK} tickLine={false} axisLine={false} />
          <ZAxis range={[80, 80]} />
          <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ strokeDasharray: '3 3' }} />
          <Scatter data={data} fill={primaryColor} />
        </ScatterChart>
      );
  }
}

export function ChartBlock(props: ChartBlockProps) {
  return (
    <figure className="my-8 rounded-2xl border border-line bg-surface p-5 shadow-soft sm:p-6">
      <figcaption className="mb-5">
        <p className="text-base font-semibold text-ink">{props.title}</p>
        {props.description && <p className="mt-1 text-sm leading-relaxed text-muted">{props.description}</p>}
      </figcaption>
      <div className="h-72 w-full sm:h-80">
        <ResponsiveContainer width="100%" height="100%">
          {renderChart(props)}
        </ResponsiveContainer>
      </div>
      {props.note && <p className="mt-4 border-t border-line pt-4 text-sm leading-relaxed text-muted">{props.note}</p>}
    </figure>
  );
}
