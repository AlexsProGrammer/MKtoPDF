/** "No colored backgrounds". `scope` is the element around the document. */
export const plainCss = (scope: string) => `
${scope} :is(blockquote, pre, code, th, tbody td, .callout, .callout-title, .code-language-label, .remote-blocked) {
  background: transparent !important;
}
${scope} mark { background: transparent !important; border-bottom: 2px solid currentColor; border-radius: 0; }
`;
