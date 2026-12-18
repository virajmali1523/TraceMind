export const TRACEMIND_BRAND = {
  name: 'TraceMind',
  tagline: 'Field Operations Intelligence',
  colors: {
    primary: '#98272A',
    primaryHover: '#7A1E21',
    primaryTint: '#FBEAEA',
    secondary: '#7A1E21',
    accent: '#98272A',
    background: '#F8F9FA',
    surface: '#FFFFFF',
    text: '#1E242B',
    muted: '#5C6773',
    border: '#E2E6EA',
    success: '#26966A',
    warning: '#E8A23B',
    danger: '#D9534F',
  },
} as const;

export const API_CONSTANTS = {
  prefix: 'api',
  version: 'v1',
  refreshTokenCookieName: 'tm_refresh_token',
  defaultPage: 1,
  defaultLimit: 20,
  maxLimit: 100,
} as const;
