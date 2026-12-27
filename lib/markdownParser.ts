/**
 * A leading `---` can also be an ordinary ruler, so the block counts as front matter
 * only if it is closed and every line in it looks like YAML.
 */
function startsWithFrontMatter(content: string): boolean {
    const [first, ...rest] = content.split(/\r?\n/);
    const end = rest.findIndex((line) => /^---\s*$/.test(line));
    if (!/^---\s*$/.test(first) || end < 1) return false;
    const key = /^[^\s:#-][^:]*:(\s|$)/;
    return key.test(rest[0]) && rest.slice(0, end).every((line) => key.test(line) || /^(\s.*|-(\s.*)?|#.*)?$/.test(line));
}

/**
 * Transforms Markdown to raw HTML string.
 * This function runs in a Worker (no DOM). KaTeX rendering is deferred to the main thread.
 * 
 * Supports mixed Markdown + HTML: markdown syntax inside HTML tags is properly rendered.
 * 
 * @param content Raw markdown string
 * @returns Promise that resolves to raw HTML string
 */
export async function parseMarkdown(content: string): Promise<string> {
    try {
        if (!content) return "";

        const { unified } = await import('unified');
        const { default: remarkParse } = await import('remark-parse');
        const { default: remarkGfm } = await import('remark-gfm');
        const { default: remarkMath } = await import('remark-math');
        const { default: remarkRehype } = await import('remark-rehype');
        const { default: rehypeRaw } = await import('rehype-raw');
        const { default: rehypeHighlight } = await import('rehype-highlight');
        const { default: rehypeStringify } = await import('rehype-stringify');
        const { default: remarkFrontmatter } = await import('remark-frontmatter');
        const { rehypeHeadingIds } = await import('./headingIds');
        const { extractAndProtectHtml, restoreHtml } = await import('./markdownPreprocess');

        // 1. Extract raw HTML tags and replace with text markers
        //    For paired tags: MKTOPDF_OPEN_N content MKTOPDF_CLOSE_N
        //    For self-closing tags: MKTOPDF_TAG_N
        //    This allows markdown syntax inside HTML tags to be properly processed.
        const { markdown: cleanMarkdown, htmlMap } = extractAndProtectHtml(content);

        // 2. Process the cleaned markdown through the remark/rehype pipeline
        const processor = unified().use(remarkParse);
        // Front matter is metadata and is not printed.
        if (startsWithFrontMatter(content)) processor.use(remarkFrontmatter, ['yaml']);
        const file = await processor
            .use(remarkGfm)
            .use(remarkMath)
            .use(remarkRehype, { allowDangerousHtml: true })
            .use(rehypeRaw)
            .use(rehypeHeadingIds)
            // rehype-highlight has no DOM dependency — safe for Worker
            .use(rehypeHighlight, { ignoreMissing: true, plainText: ['mermaid', 'math'] } as any)
            // NOTE: rehype-katex removed — it requires DOM. KaTeX renders on main thread.
            .use(rehypeStringify)
            .process(cleanMarkdown);

        return restoreHtml(String(file), htmlMap);
    } catch (error) {
        console.error("Markdown parsing error:", error);
        // Return a visible error block in the HTML output
        return `<div style="color: red; border: 1px solid red; padding: 1rem;">
      <strong>Processing Error:</strong> ${(error as Error).message}
    </div>`;
    }
}
