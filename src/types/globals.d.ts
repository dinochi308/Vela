// Build-time globals injected by vite.config.ts.
declare const __APP_VERSION__: string;

declare module '*?url' {
  const url: string;
  export default url;
}
