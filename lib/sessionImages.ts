export const INTERNAL_IMAGE_PREFIX = 'mkimg://';
export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;

export const SUPPORTED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

export interface SessionImageAsset {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  createdAt: number;
  objectUrl: string;
}

export function buildInternalImageUrl(id: string): string {
  return `${INTERNAL_IMAGE_PREFIX}${id}`;
}

export function parseInternalImageId(url: string): string | null {
  if (!url) return null;

  let rawId: string;
  if (url.startsWith(INTERNAL_IMAGE_PREFIX)) {
    rawId = url.slice(INTERNAL_IMAGE_PREFIX.length);
  } else if (url.startsWith('mkimg:/')) {
    rawId = url.slice('mkimg:/'.length);
  } else if (url.startsWith('mkimg:')) {
    rawId = url.slice('mkimg:'.length);
  } else {
    return null;
  }

  // Normalization handles browser/parser URL canonicalization differences.
  const withoutQueryHash = rawId.split('#')[0].split('?')[0];
  let decoded: string;
  try {
    decoded = decodeURIComponent(withoutQueryHash);
  } catch {
    return null;
  }
  const normalized = decoded
    .replace(/^\/\/+/, '')
    .replace(/^\/+/, '')
    .replace(/\/+$/, '')
    .trim();

  return normalized || null;
}

function getInternalImageIdFromElement(img: HTMLImageElement): string | null {
  const attrSrc = img.getAttribute('src') || '';
  const fromAttr = parseInternalImageId(attrSrc);
  if (fromAttr) return fromAttr;

  return parseInternalImageId(img.src || '');
}

export function validateImageFile(file: File): string | null {
  if (!SUPPORTED_IMAGE_MIME_TYPES.has(file.type)) {
    return 'Unsupported image type. Use PNG, JPEG, WebP, or GIF.';
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    return 'Image is too large. Maximum allowed size is 5 MB.';
  }
  return null;
}

/** The files of a paste or drop, divided into images that can be stored and everything else. */
export function splitImageFiles(data: DataTransfer | null): { images: File[]; others: File[] } {
  const files = Array.from(data?.files ?? []);
  const images = files.filter((file) => SUPPORTED_IMAGE_MIME_TYPES.has(file.type));
  return { images, others: files.filter((file) => !images.includes(file)) };
}

/** Pasted screenshots are all called "image.png", so they get the date and time instead. */
export function nameScreenshot(file: File, now = new Date()): File {
  if (!/^(image\.\w+)?$/.test(file.name)) return file;
  const two = (n: number) => String(n).padStart(2, '0');
  const date = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  const time = `${two(now.getHours())}.${two(now.getMinutes())}.${two(now.getSeconds())}`;
  const extension = file.type.split('/')[1] ?? 'png';
  return new File([file], `Screenshot ${date} ${time}.${extension}`, { type: file.type });
}

/** A file name as the description of an image. Brackets would end it early. */
export const imageAltText = (name: string) => name.replace(/\.[^/.]+$/, '').replace(/[[\]]/g, '') || 'alt text';

/** Return the set of unique mkimg IDs referenced anywhere in the given markdown string. */
export function extractMkimgIds(markdownText: string): string[] {
  const ids = new Set<string>();
  // Match mkimg:// followed by UUID characters (handles browser URL normalization)
  const pattern = /mkimg:\/+([a-zA-Z0-9_-]+)/g;
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(markdownText)) !== null) {
    ids.add(m[1]);
  }
  return Array.from(ids);
}

const describeImage = (img: HTMLImageElement) => img.getAttribute('alt') || img.getAttribute('src') || 'Image';

/** Names of the images in the document that are not in the image store. */
export function findMissingImages(container: HTMLElement, imageSourceMap: Record<string, string>): string[] {
  return Array.from(container.querySelectorAll('img'))
    .filter((img) => {
      const id = getInternalImageIdFromElement(img);
      return !!id && !imageSourceMap[id];
    })
    .map(describeImage);
}

/** Names of the images that do not load, in document order. Stored images must be replaced first. */
export async function findBrokenImages(container: HTMLElement, timeoutMs = 5000): Promise<string[]> {
  const results = await Promise.all(
    Array.from(container.querySelectorAll('img'), async (img) => {
      const src = img.getAttribute('src');
      // Images that are not stored are reported by findMissingImages.
      if (!src || parseInternalImageId(src)) return null;
      const probe = new Image();
      probe.referrerPolicy = 'no-referrer';
      const loaded = await new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => resolve(false), timeoutMs);
        const done = (ok: boolean) => { clearTimeout(timer); resolve(ok); };
        probe.onload = () => done(true);
        probe.onerror = () => done(false);
        probe.src = src;
      });
      return loaded ? null : describeImage(img);
    }),
  );
  return results.filter((name): name is string => name !== null);
}

export function replaceInternalImageSources(
  container: HTMLElement,
  imageSourceMap: Record<string, string>
): number {
  const imageEls = container.querySelectorAll('img');
  let unresolvedCount = 0;

  imageEls.forEach((img) => {
    const internalId = getInternalImageIdFromElement(img);
    if (!internalId) return;

    const resolved = imageSourceMap[internalId];
    if (resolved) {
      img.setAttribute('src', resolved);
      return;
    }

    unresolvedCount += 1;
    img.setAttribute('alt', `${img.getAttribute('alt') || 'Image'} (not found in current session)`);
    img.style.opacity = '0.5';
    img.style.border = '1px dashed #ef4444';
  });

  return unresolvedCount;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to convert blob to data URL.'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read blob.'));
    reader.readAsDataURL(blob);
  });
}

async function sourceToDataUrl(src: string): Promise<string> {
  const response = await fetch(src, { referrerPolicy: 'no-referrer' });
  const blob = await response.blob();
  return blobToDataUrl(blob);
}

export async function inlineImageSourcesForExport(
  container: HTMLElement,
  imageSourceMap: Record<string, string>
): Promise<void> {
  const imageEls = Array.from(container.querySelectorAll('img'));

  for (const img of imageEls) {
    const rawSrc = img.getAttribute('src') || img.src || '';
    const internalId = getInternalImageIdFromElement(img);
    const src = internalId ? imageSourceMap[internalId] : rawSrc;

    if (!src) continue;

    // Already a data URL — write it back so mkimg:// src is replaced before printing.
    if (src.startsWith('data:')) {
      img.setAttribute('src', src);
      continue;
    }

    if (internalId && !imageSourceMap[internalId]) {
      continue;
    }

    try {
      if (src.startsWith('blob:') || src.startsWith('http://') || src.startsWith('https://')) {
        const dataUrl = await sourceToDataUrl(src);
        img.setAttribute('src', dataUrl);
      }
    } catch {
      // Keep the original src if conversion fails.
    }
  }
}