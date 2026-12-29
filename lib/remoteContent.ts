/**
 * Keeps a document from loading anything from other servers until the user allows it.
 * Loading tells that server the reader's internet address and that the document was opened.
 */

/** True if a browser would ask another server for this address. */
export function isRemoteUrl(url: string): boolean {
  try {
    // The browser's own rules, which also cover `//host`, `\\host` and line breaks in an address.
    const target = new URL(url, window.location.href);
    return /^(https?|ftp|wss?):$/.test(target.protocol) && target.origin !== window.location.origin;
  } catch {
    return false;
  }
}

const codePoint = (hex: string) => {
  const value = parseInt(hex, 16);
  return value <= 0x10ffff ? String.fromCodePoint(value) : '';
};

/** Resolves the backslash escapes of CSS, JSON and YAML. */
const unescapeText = (text: string) =>
  text.replace(
    /\\(?:U([0-9a-fA-F]{8})|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|([0-9a-fA-F]{1,6})[ \t\r\n\f]?|([^]))/g,
    (_, long, short, byte, css, other) => other ?? codePoint(long ?? short ?? byte ?? css),
  );

const ADDRESS = /[\\/]{2}|https?:|ftp:/i;
/** An address that names another server. Embedded `data:` content is not one. */
const namesServer = (text: string) => ADDRESS.test(text.replace(/data:[^"'\s)>]+/gi, '').replace(/[\t\r\n]/g, ''));

const CSS_LOADS = /url\s*\(|image-set\s*\(|@import/i;
const cssLoadsRemote = (css: string) => {
  const plain = unescapeText(css);
  return CSS_LOADS.test(plain) && namesServer(plain);
};

const DIAGRAM_LOADS = /<[\s/]*(img|image|video|audio|source|picture|input|style|link|object|embed|iframe|svg|table|td|body)\b|url\s*\(|@import|image-set\s*\(|\b(src|srcset|poster|background)\s*=/i;

/**
 * True if drawing this Mermaid diagram could load something from another server. Mermaid puts labels
 * into the page while it draws, so such a diagram must not be drawn at all. When in doubt, true.
 */
export function diagramLoadsRemote(source: string): boolean {
  // Mermaid writes characters as #60; or #colon; and HTML as &#60; or &colon;.
  const entities = source.replace(/#(\d+);/g, '&#$1;').replace(/#(\w+);/g, '&$1;');
  const decoded = new DOMParser().parseFromString(entities.replace(/</g, '&lt;'), 'text/html').body.textContent ?? '';
  // Twice, for CSS escapes inside a JSON setting.
  const plain = unescapeText(unescapeText(decoded));
  return DIAGRAM_LOADS.test(plain) && namesServer(plain);
}

const hostOf = (url: string) => {
  try {
    return new URL(url, window.location.href).hostname;
  } catch {
    return '';
  }
};

const SOURCES = ['src', 'srcset', 'poster', 'background'];
const REMOTE_IN_SRCSET = /(^|,)\s*(https?:|ftp:|[\\/]{2})/i;

/** Removes every way in which this element loads from another server, and marks it if there was one. */
export function blockElement(element: Element): void {
  let address = '';

  for (const name of SOURCES) {
    const value = element.getAttribute(name);
    if (value === null) continue;
    // A list of addresses is removed as a whole: `src` still shows local pictures.
    const remote = name === 'srcset' ? REMOTE_IN_SRCSET.test(value) : isRemoteUrl(value);
    if (remote) {
      address ||= value.trim().split(/\s+/)[0];
      if (name === 'src') element.setAttribute('data-remote-src', value);
    }
    if (remote || name === 'srcset') element.removeAttribute(name);
  }

  const isLink = element.localName === 'a' || element.localName === 'area';
  for (const { name, value } of Array.from(element.attributes)) {
    if (name === 'style' || name.startsWith('data-')) continue;
    // Images inside SVG use `href`. In SVG, attributes such as `fill` can hold url(...) too.
    const loads = ((name === 'href' || name === 'xlink:href') && !isLink && isRemoteUrl(value)) ||
      (/url\(|image-set\(/i.test(value) && cssLoadsRemote(value));
    if (!loads) continue;
    address ||= value.match(/(https?:|ftp:|[\\/]{2})[^"')\s]+/i)?.[0] ?? value;
    element.removeAttribute(name);
  }

  const style = element.getAttribute('style');
  if (style !== null && /url\(|image-set\(|\\/i.test(style)) {
    if (cssLoadsRemote(style)) address ||= unescapeText(style).match(/(https?:|ftp:|\/\/)[^"')\s]+/i)?.[0] ?? '';
    element.removeAttribute('style');
  }

  if (!address) return;
  const label = element.getAttribute('alt') || (element.localName === 'img' ? 'Image' : 'Content');
  const host = hostOf(address);
  element.setAttribute('data-blocked-remote', host ? `${label} (${host})` : label);
}

/** Allowed pictures must not tell their server which page they are shown on. */
export function hideReferrer(element: Element): void {
  const src = element.getAttribute('src');
  if (element.localName === 'img' && src && isRemoteUrl(src)) element.setAttribute('referrerpolicy', 'no-referrer');
}

/** For a finished diagram, which has its own style elements. */
export function stripRemote(root: ParentNode): void {
  root.querySelectorAll('*').forEach((element) => {
    if (element.localName !== 'style') return blockElement(element);
    const css = element.textContent ?? '';
    if (!cssLoadsRemote(css)) return;
    // Diagrams only need addresses that point into themselves, such as url(#arrow).
    element.textContent = unescapeText(css)
      .replace(/@import[^;]*;?/gi, '')
      .replace(/url\(\s*(?!["']?#)[^)]*\)/gi, 'none')
      .replace(/image-set\(/gi, 'none(');
  });
}

/** Puts a note in place of every picture that was not loaded. */
export function showBlockedImages(container: HTMLElement): void {
  container.querySelectorAll('img[data-remote-src]').forEach((img) => {
    const label = img.getAttribute('data-blocked-remote') ?? 'Image';
    const note = document.createElement('span');
    note.className = 'remote-blocked';
    note.setAttribute('data-blocked-remote', label);
    note.textContent = `Image not loaded: ${label}`;
    img.replaceWith(note);
  });
}
