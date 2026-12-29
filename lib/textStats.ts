/** Words and characters of a document as a reader sees it: without code and link addresses. */
import remarkFrontmatter from 'remark-frontmatter';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkParse from 'remark-parse';
import { unified } from 'unified';

export interface TextStats {
  words: number;
  characters: number;
  /** Reading time, rounded up. */
  minutes: number;
}

const WORDS_PER_MINUTE = 200;

interface Node {
  type: string;
  value?: string;
  url?: string;
  children?: Node[];
  position?: { start: { offset?: number }; end: { offset?: number } };
}

const SKIPPED = new Set(['code', 'inlineCode', 'math', 'inlineMath', 'yaml', 'definition', 'footnoteReference']);
/** Nodes whose text does not run into the next one. */
const BLOCKS = new Set(['paragraph', 'heading', 'tableCell', 'listItem', 'blockquote', 'html', 'break', 'footnoteDefinition']);

const withoutTags = (html: string) =>
  html.replace(/<!--[\s\S]*?-->|<(style|script)\b[\s\S]*?<\/\1\s*>|<[^>]*>/gi, '').replace(/&nbsp;/g, ' ');

/** Markers of this app that are not text: ==marked==, worksheet elements and callout types. */
const withoutMarkers = (text: string) => text.replace(/==|:::\w+\[[^\]]*\]:::|^\[![\w-]+\][+-]?/g, '');

let processor: ReturnType<typeof createProcessor> | undefined;
const createProcessor = () => unified().use(remarkParse).use(remarkGfm).use(remarkMath).use(remarkFrontmatter, ['yaml']);

/** The visible text between two positions of the source, block by block. */
function visibleText(markdown: string, from: number, to: number): string[] {
  processor ??= createProcessor();
  const blocks = [''];
  const end = () => { if (blocks[blocks.length - 1]) blocks.push(''); };

  const visit = (node: Node) => {
    if (SKIPPED.has(node.type)) return;
    const start = node.position?.start.offset ?? 0;
    const stop = node.position?.end.offset ?? markdown.length;
    if (stop <= from || start >= to) return;
    // A link that shows its own address.
    if (node.type === 'link' && node.children?.length === 1 && node.url?.endsWith(node.children[0].value ?? '\0')) return;

    if (BLOCKS.has(node.type)) end();
    if (node.type === 'text' || node.type === 'html') {
      // Partly selected: take what is selected from the source.
      const value = start >= from && stop <= to ? node.value! : markdown.slice(Math.max(start, from), Math.min(stop, to));
      blocks[blocks.length - 1] += node.type === 'html' ? withoutTags(value) : value;
    }
    node.children?.forEach(visit);
    if (BLOCKS.has(node.type)) end();
  };
  visit(processor.parse(markdown) as Node);
  return blocks.map((block) => withoutMarkers(block).trim()).filter(Boolean);
}

export function countText(markdown: string, from = 0, to = markdown.length): TextStats {
  const byWord = new Intl.Segmenter(undefined, { granularity: 'word' });
  // A symbol made of several code points, such as a family emoji, is one character.
  const byCharacter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  let words = 0;
  let characters = 0;
  for (const block of visibleText(markdown, from, to)) {
    for (const part of byWord.segment(block)) if (part.isWordLike) words += 1;
    for (const _ of byCharacter.segment(block.replace(/\n/g, ' '))) characters += 1;
  }
  return { words, characters, minutes: Math.ceil(words / WORDS_PER_MINUTE) };
}
