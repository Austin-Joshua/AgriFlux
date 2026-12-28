import React from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

const CHART_COLORS = {
  brand: 'var(--af-chart-1)',
  teal: 'var(--af-chart-4)',
  copper: 'var(--af-chart-2)',
};

const PIE_PALETTE = [
  'var(--af-chart-1)',
  'var(--af-chart-2)',
  'var(--af-chart-3)',
  'var(--af-chart-4)',
  'var(--af-chart-5)',
];

const tooltipStyle: React.CSSProperties = {
  backgroundColor: 'var(--af-tooltip-bg)',
  borderColor: 'var(--af-tooltip-border)',
  borderRadius: '0.75rem',
  color: 'var(--af-text)',
  fontSize: '12px',
  boxShadow: '0 10px 25px -10px rgba(0, 0, 0, 0.35)',
};

export interface SatelliteChartProps {
  hasMultiDateNdvi: boolean;
  ndviTrendData: Array<Record<string, unknown>>;
  ndviDistData: Array<{ metric: string; value: number; fill: string }>;
  meanLabel: string;
  medianLabel: string;
}

export const DashboardSatelliteChart: React.FC<SatelliteChartProps> = ({
  hasMultiDateNdvi,
  ndviTrendData,
  ndviDistData,
  meanLabel,
  medianLabel,
}) => (
  <ResponsiveContainer width="100%" height="100%">
    {hasMultiDateNdvi ? (
      <AreaChart data={ndviTrendData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--af-chart-grid)" />
        <XAxis
          dataKey="date"
          tick={{ fontSize: 11, fill: 'var(--af-chart-axis)' }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          domain={[-0.1, 1]}
          tick={{ fontSize: 11, fill: 'var(--af-chart-axis)' }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip contentStyle={tooltipStyle} />
        <Legend wrapperStyle={{ fontSize: '11px' }} />
        <Area
          type="monotone"
          dataKey="mean"
          name={meanLabel}
          stroke={CHART_COLORS.brand}
          fill={CHART_COLORS.brand}
          fillOpacity={0.22}
          strokeWidth={2}
        />
        <Area
          type="monotone"
          dataKey="median"
          name={medianLabel}
          stroke={CHART_COLORS.teal}
          fill={CHART_COLORS.teal}
          fillOpacity={0.1}
          strokeWidth={2}
        />
      </AreaChart>
    ) : (
      <BarChart
        data={ndviDistData}
        accessibilityLayer={false}
        margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
      >
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--af-chart-grid)" />
        <XAxis
          dataKey="metric"
          tick={{ fontSize: 11, fill: 'var(--af-chart-axis)' }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          domain={[-0.1, 0.7]}
          tick={{ fontSize: 11, fill: 'var(--af-chart-axis)' }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          formatter={(val: unknown) => [Number(val).toFixed(3), 'NDVI']}
        />
        <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={42}>
          {ndviDistData.map((entry) => (
            <Cell key={entry.metric} fill={entry.fill} />
          ))}
        </Bar>
      </BarChart>
    )}
  </ResponsiveContainer>
);

export interface WeatherChartProps {
  data: Array<Record<string, unknown>>;
  rainLabel: string;
  maxTempLabel: string;
  minTempLabel: string;
}

export const DashboardWeatherChart: React.FC<WeatherChartProps> = ({
  data,
  rainLabel,
  maxTempLabel,
  minTempLabel,
}) => (
  <ResponsiveContainer width="100%" height="100%">
    <ComposedChart
      data={data}
      accessibilityLayer={false}
      margin={{ top: 8, right: 4, left: -18, bottom: 0 }}
    >
      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--af-chart-grid)" />
      <XAxis
        dataKey="date"
        tick={{ fontSize: 11, fill: 'var(--af-chart-axis)' }}
        axisLine={false}
        tickLine={false}
      />
      <YAxis
        yAxisId="temp"
        tick={{ fontSize: 11, fill: 'var(--af-chart-axis)' }}
        axisLine={false}
        tickLine={false}
        unit="°"
      />
      <YAxis
        yAxisId="rain"
        orientation="right"
        tick={{ fontSize: 10, fill: 'var(--af-chart-axis)' }}
        axisLine={false}
        tickLine={false}
        unit="mm"
        width={34}
      />
      <Tooltip contentStyle={tooltipStyle} />
      <Legend wrapperStyle={{ fontSize: '11px' }} />
      <Bar
        yAxisId="rain"
        dataKey="rain"
        name={rainLabel}
        fill={CHART_COLORS.teal}
        fillOpacity={0.6}
        radius={[4, 4, 0, 0]}
        maxBarSize={18}
      />
      <Line
        yAxisId="temp"
        type="monotone"
        dataKey="max"
        name={maxTempLabel}
        stroke={CHART_COLORS.copper}
        strokeWidth={2}
        dot={{ r: 2.5 }}
      />
      <Line
        yAxisId="temp"
        type="monotone"
        dataKey="min"
        name={minTempLabel}
        stroke={CHART_COLORS.brand}
        strokeWidth={2}
        dot={{ r: 2.5 }}
      />
    </ComposedChart>
  </ResponsiveContainer>
);

export interface MarketChartProps {
  data: Array<Record<string, unknown>>;
  formatValue: (val: number) => string;
  minLabel: string;
  modalLabel: string;
  maxLabel: string;
}

export const DashboardMarketChart: React.FC<MarketChartProps> = ({
  data,
  formatValue,
  minLabel,
  modalLabel,
  maxLabel,
}) => (
  <ResponsiveContainer width="100%" height="100%">
    <BarChart
      data={data}
      accessibilityLayer={false}
      margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
    >
      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--af-chart-grid)" />
      <XAxis
        dataKey="name"
        tick={{ fontSize: 10, fill: 'var(--af-chart-axis)' }}
        axisLine={false}
        tickLine={false}
      />
      <YAxis
        tick={{ fontSize: 10, fill: 'var(--af-chart-axis)' }}
        axisLine={false}
        tickLine={false}
        width={44}
      />
      <Tooltip contentStyle={tooltipStyle} formatter={(val: unknown) => [formatValue(Number(val)), '']} />
      <Legend wrapperStyle={{ fontSize: '11px' }} />
      <Bar dataKey="min" name={minLabel} fill={CHART_COLORS.teal} radius={[4, 4, 0, 0]} maxBarSize={16} />
      <Bar dataKey="modal" name={modalLabel} fill={CHART_COLORS.brand} radius={[4, 4, 0, 0]} maxBarSize={16} />
      <Bar dataKey="max" name={maxLabel} fill={CHART_COLORS.copper} radius={[4, 4, 0, 0]} maxBarSize={16} />
    </BarChart>
  </ResponsiveContainer>
);

export interface CropAreaChartProps {
  data: Array<{ name: string; hectares: number }>;
  haLabel: string;
}

export const DashboardCropAreaChart: React.FC<CropAreaChartProps> = ({ data, haLabel }) => (
  <ResponsiveContainer width="100%" height="100%">
    <PieChart accessibilityLayer={false} tabIndex={-1}>
      <Pie
        rootTabIndex={-1}
        data={data}
        dataKey="hectares"
        nameKey="name"
        innerRadius={26}
        outerRadius={42}
        paddingAngle={3}
      >
        {data.map((entry, idx) => (
          <Cell key={entry.name} fill={PIE_PALETTE[idx % PIE_PALETTE.length]} />
        ))}
      </Pie>
      <Tooltip contentStyle={tooltipStyle} formatter={(val: unknown) => [`${val} ${haLabel}`, '']} />
    </PieChart>
  </ResponsiveContainer>
);

export interface ExpenseChartProps {
  data: Array<Record<string, unknown>>;
}

export const DashboardExpenseChart: React.FC<ExpenseChartProps> = ({ data }) => (
  <ResponsiveContainer width="100%" height="100%">
    <BarChart
      data={data}
      accessibilityLayer={false}
      margin={{ top: 4, right: 4, left: -16, bottom: 0 }}
    >
      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--af-chart-grid)" />
      <XAxis
        dataKey="category"
        tick={{ fontSize: 10, fill: 'var(--af-chart-axis)' }}
        axisLine={false}
        tickLine={false}
      />
      <YAxis
        tick={{ fontSize: 10, fill: 'var(--af-chart-axis)' }}
        axisLine={false}
        tickLine={false}
      />
      <Tooltip contentStyle={tooltipStyle} />
      <Bar dataKey="amount" fill={CHART_COLORS.copper} radius={[4, 4, 0, 0]} maxBarSize={28} />
    </BarChart>
  </ResponsiveContainer>
);
