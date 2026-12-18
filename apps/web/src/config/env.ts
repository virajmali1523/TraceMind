export const WEB_ENV = {
  appName: process.env.NEXT_PUBLIC_APP_NAME ?? 'TraceMind',
  apiUrl: process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1',
  wsUrl: process.env.NEXT_PUBLIC_WS_URL ?? 'http://localhost:4000',
  mapStyleUrl:
    process.env.NEXT_PUBLIC_MAP_STYLE_URL ?? 'https://demotiles.maplibre.org/style.json',
} as const;
