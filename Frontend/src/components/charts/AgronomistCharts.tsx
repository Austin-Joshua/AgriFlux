import React from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface AgronomistVisitsChartProps {
  data: Array<{ date: string; visits: number }>;
  chartGridColor: string;
  chartAxisColor: string;
  tooltipStyle: React.CSSProperties;
  visitsLabel: string;
}

export const AgronomistVisitsChart: React.FC<AgronomistVisitsChartProps> = ({
  data,
  chartGridColor,
  chartAxisColor,
  tooltipStyle,
  visitsLabel,
}) => (
  <ResponsiveContainer width="100%" height={195}>
    <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
      <defs>
        <linearGradient id="agVisitsGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.34} />
          <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.02} />
        </linearGradient>
      </defs>
      <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
      <XAxis
        dataKey="date"
        tick={{ fontSize: 10, fill: chartAxisColor }}
        axisLine={false}
        tickLine={false}
      />
      <YAxis
        allowDecimals={false}
        tick={{ fontSize: 11, fill: chartAxisColor }}
        axisLine={false}
        tickLine={false}
      />
      <Tooltip contentStyle={tooltipStyle} formatter={(val: number) => [val, visitsLabel]} />
      <Area
        type="monotone"
        dataKey="visits"
        stroke="#3b82f6"
        fill="url(#agVisitsGrad)"
        strokeWidth={2.2}
      />
    </AreaChart>
  </ResponsiveContainer>
);

export interface AgronomistCasePieChartProps {
  data: Array<{ name: string; value: number; color: string }>;
  tooltipStyle: React.CSSProperties;
}

export const AgronomistCasePieChart: React.FC<AgronomistCasePieChartProps> = ({
  data,
  tooltipStyle,
}) => (
  <PieChart width={148} height={148} accessibilityLayer={false} tabIndex={-1}>
    <Pie
      rootTabIndex={-1}
      data={data}
      cx={74}
      cy={74}
      innerRadius={42}
      outerRadius={66}
      dataKey="value"
      stroke="none"
    >
      {data.map((c, i) => (
        <Cell key={i} fill={c.color} />
      ))}
    </Pie>
    <Tooltip contentStyle={tooltipStyle} />
  </PieChart>
);
