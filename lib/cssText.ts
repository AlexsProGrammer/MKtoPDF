/** Makes text safe to put between the quotes of a CSS string. */
export function escapeCssString(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    // Rules are written into <style> elements, which "</style>" would close.
    .replace(/</g, '\\3C ')
    .replace(/\r\n|\r|\n/g, '\\A ');
}
