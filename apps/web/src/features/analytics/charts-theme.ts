export const CHART_COLORS = {
  primary: '#98272A',
  primaryHover: '#7A1E21',
  primaryTint: '#FBEAEA',
  secondary: '#334155',
  slate: '#1E242B',
  muted: '#5C6773',
  border: '#E2E6EA',
  success: '#26966A',
  warning: '#E8A23B',
  danger: '#D9534F',
  info: '#2563EB',
  neutral: '#94A3B8',
} as const;

export const CHART_AXIS_TICK = {
  fontSize: 11,
  fill: CHART_COLORS.muted,
} as const;

export const CHART_AXIS_TICK_COMPACT = {
  fontSize: 10,
  fill: CHART_COLORS.muted,
} as const;

export const CHART_GRID_PROPS = {
  strokeDasharray: '3 3',
  stroke: CHART_COLORS.border,
} as const;

export const TOOLTIP_STYLE = {
  backgroundColor: '#FFFFFF',
  borderColor: CHART_COLORS.border,
  borderRadius: '0.5rem',
  fontSize: '12px',
  color: CHART_COLORS.slate,
  boxShadow: '0 4px 12px -2px rgb(30 36 43 / 0.08)',
} as const;
