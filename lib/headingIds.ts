import GithubSlugger from 'github-slugger';

// Keeps heading IDs apart from the app's own, and stops DOMPurify from removing IDs such as "title".
export const HEADING_ID_PREFIX = 'md-h-';

// HTML tags are still text markers at this stage, see extractAndProtectHtml.
const TAG_MARKER = /HTML(?:OPEN|CLOSE|TAG)\d{6}/g;

function walk(node: any, visit: (element: any) => void): void {
  if (node.type === 'element') visit(node);
  node.children?.forEach((child: any) => walk(child, visit));
}

function textOf(node: any): string {
  return node.type === 'text' ? node.value : (node.children ?? []).map(textOf).join('');
}

function decode(fragment: string): string {
  try {
    return decodeURIComponent(fragment);
  } catch {
    return fragment;
  }
}

/** Gives headings GitHub-style IDs and points `#` links at them. */
export function rehypeHeadingIds() {
  return (tree: any) => {
    const slugger = new GithubSlugger();
    const slugs = new Set<string>();

    walk(tree, (element) => {
      if (!/^h[1-6]$/.test(element.tagName) || element.properties.id) return;
      const slug = slugger.slug(textOf(element).replace(TAG_MARKER, ''));
      slugs.add(slug);
      element.properties.id = HEADING_ID_PREFIX + slug;
    });

    walk(tree, (element) => {
      const href = element.tagName === 'a' ? String(element.properties.href ?? '') : '';
      if (!href.startsWith('#')) return;
      const target = decode(href.slice(1));
      if (slugs.has(target)) element.properties.href = '#' + encodeURI(HEADING_ID_PREFIX + target);
    });
  };
}
