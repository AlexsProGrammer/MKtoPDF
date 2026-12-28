// Stylesheets imported as text (handled by Vite).
declare module '*.css?inline' {
  const css: string;
  export default css;
}
