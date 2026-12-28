/** The fonts that come with the app, so that a document looks the same on every device. */
import interCss from '@fontsource-variable/inter/wght.css?inline';
import interItalicCss from '@fontsource-variable/inter/wght-italic.css?inline';
import firaCss from '@fontsource/fira-code/400.css?inline';
import firaBoldCss from '@fontsource/fira-code/700.css?inline';

const inter = `${interCss}\n${interItalicCss}`;

/** For the app and for the print frames. */
export const FONT_CSS = [
  inter,
  // Also under the plain name, which older documents use, so that an installed copy does not differ.
  inter.replaceAll('Inter Variable', 'Inter'),
  firaCss,
  firaBoldCss,
].join('\n');

export function addFontFaces(): void {
  const style = document.createElement('style');
  style.id = 'mktopdf-fonts';
  style.textContent = FONT_CSS;
  document.head.appendChild(style);
}

/** A font that does not arrive must not block the export. */
const FONT_WAIT_MS = 5000;

/**
 * Loads the declared fonts, with the character sets that `text` needs. Browsers otherwise load a
 * font only once it is shown, after the text has been measured with another one.
 */
export async function loadDocumentFonts(fonts: FontFaceSet | undefined, text: string, math = false): Promise<void> {
  if (!fonts?.load) return;
  const faces = Array.from(fonts);
  const families = new Set(faces.map((face) => face.family.replace(/["']/g, '')));
  const loads: Promise<unknown>[] = [];
  for (const family of families) {
    // The math fonts are many, and only needed for formulas.
    if (family.startsWith('KaTeX_')) continue;
    for (const variant of ['400', '700', 'italic 400', 'italic 700']) {
      loads.push(fonts.load(`${variant} 16px "${family}"`, text));
    }
  }
  if (math) loads.push(...faces.filter((face) => face.family.includes('KaTeX_')).map((face) => face.load()));
  await Promise.race([
    Promise.allSettled(loads),
    new Promise((resolve) => setTimeout(resolve, FONT_WAIT_MS)),
  ]);
}
