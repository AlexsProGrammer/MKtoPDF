/** Rules for reading and writing Markdown files. */
import { dataUrlToBlob } from '../storage/legacy';
import { SUPPORTED_IMAGE_MIME_TYPES, MAX_IMAGE_SIZE_BYTES, buildInternalImageUrl, parseInternalImageId } from '../sessionImages';

export const DOCUMENT_EXTENSIONS = /\.(md|markdown|txt)$/i;
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
const MAX_NAME_CHARACTERS = 60;

/** A file name without extension that Windows, macOS and Linux all accept. */
export function safeFileName(title: string): string {
  const cleaned = title.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '_');
  const trimmed = Array.from(cleaned).slice(0, MAX_NAME_CHARACTERS).join('').replace(/^[\s.]+|[\s.]+$/g, '');
  if (!trimmed) return 'document';
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(trimmed) ? `${trimmed}_` : trimmed;
}

/** The text of a file with `\n` line endings, or null if it is not UTF-8 or UTF-16 text. */
export function decodeDocument(bytes: Uint8Array): string | null {
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
  let text: string;
  try {
    // The byte order mark is removed by the decoder.
    text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
  if (text.includes('\u0000')) return null;
  return text.replace(/\r\n?/g, '\n');
}

export function documentTitle(content: string, fileName: string): string {
  const frontMatter = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(content)?.[1];
  const title = frontMatter && /^title:[ \t]*(.+)$/m.exec(frontMatter)?.[1].trim().replace(/^(["'])(.*)\1$/, '$2').trim();
  return title || fileName.replace(DOCUMENT_EXTENSIONS, '').trim();
}

// Fenced blocks (also inside quotes) and inline code, which only show image syntax.
const CODE = /(^[ \t>]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t>]*\2[`~]*[ \t]*$|(?![\s\S]))|(`+)(?:(?!\3)[^\n])+?\3)/m;
// The address of an image in Markdown, a reference definition or HTML.
const TARGET = /(\]\(\s*<?|^[ \t]*\[[^\]\n]+\]:[ \t]*<?|\bsrc\s*=\s*["'])((?:data:image\/|mkimg:)[^\s)>"']+)/gm;

/** The parts of the text outside code, each passed through `edit`. */
function outsideCode(markdown: string, edit: (text: string) => string): string {
  let result = '';
  let rest = markdown;
  for (let code = CODE.exec(rest); code; code = CODE.exec(rest)) {
    result += edit(rest.slice(0, code.index)) + code[0];
    rest = rest.slice(code.index + code[0].length);
  }
  return result + edit(rest);
}

/** Replace image addresses. `replacements` holds the new address for each old one. */
async function mapImageTargets(markdown: string, replace: (url: string) => Promise<string | null>): Promise<string> {
  const urls = new Set<string>();
  outsideCode(markdown, (text) => {
    for (const match of text.matchAll(TARGET)) urls.add(match[2]);
    return text;
  });
  const replacements = new Map<string, string>();
  for (const url of urls) {
    const next = await replace(url);
    if (next) replacements.set(url, next);
  }
  if (!replacements.size) return markdown;
  return outsideCode(markdown, (text) =>
    text.replace(TARGET, (whole, before: string, url: string) => before + (replacements.get(url) ?? url)));
}

export async function blobToDataUrl(blob: Blob, type = blob.type): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(binary)}`;
}

/** An image from a `data:` address, or null if it is not one the image store accepts. */
export function imageFromDataUrl(url: unknown): Blob | null {
  if (typeof url !== 'string') return null;
  try {
    const blob = dataUrlToBlob(url);
    return SUPPORTED_IMAGE_MIME_TYPES.has(blob.type) && blob.size <= MAX_IMAGE_SIZE_BYTES ? blob : null;
  } catch {
    return null;
  }
}

/** Put stored images into the text, so that the file is complete on its own. */
export async function embedImages(markdown: string, load: (id: string) => Blob | undefined) {
  let embedded = 0;
  let missing = 0;
  const result = await mapImageTargets(markdown, async (url) => {
    const id = parseInternalImageId(url);
    if (!id) return null;
    const blob = load(id);
    if (!blob) {
      missing += 1;
      return null;
    }
    embedded += 1;
    return blobToDataUrl(blob);
  });
  return { markdown: result, embedded, missing };
}

/** The reverse: `save` stores an image and returns its ID, or null to leave it in the text. */
export function extractDataImages(markdown: string, save: (blob: Blob) => Promise<string | null>): Promise<string> {
  return mapImageTargets(markdown, async (url) => {
    const blob = url.startsWith('data:') ? imageFromDataUrl(url) : null;
    const id = blob && (await save(blob));
    return id ? buildInternalImageUrl(id) : null;
  });
}
