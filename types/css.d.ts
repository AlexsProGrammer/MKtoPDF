// Stylesheets imported as text (handled by Vite).
declare module '*.css?inline' {
  const css: string;
  export default css;
}

// Stylesheets that are only added to the page.
declare module '*.css';
