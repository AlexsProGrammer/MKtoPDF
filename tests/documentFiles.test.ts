import { describe, expect, it } from 'vitest';
import { decodeDocument, documentTitle, embedImages, extractDataImages, safeFileName } from '../lib/documents/files';
import { createBackup, parseBackup, planRestore, type BackupData } from '../lib/documents/backup';

const bytes = (text: string) => new TextEncoder().encode(text);
const image = (id: string, text = 'pixels', name = `${id}.png`) =>
  ({ id, name, mimeType: 'image/png', size: text.length, createdAt: 1, blob: new Blob([text], { type: 'image/png' }) });
const doc = (id: string, content: string, title = id) => ({ id, title, content, createdAt: 1, updatedAt: 2 });

describe('safe file names', () => {
  it.each([
    ['a/b:c', 'a_b_c'],
    ['q\\w*e?r"t<y>u|i', 'q_w_e_r_t_y_u_i'],
    ['tab\there\u0000', 'tab_here_'],
    ['', 'document'],
    ['   ', 'document'],
    ['..', 'document'],
    ['.hidden.', 'hidden'],
    ['con', 'con_'],
    ['Notes 📚', 'Notes 📚'],
  ])('%j becomes %j', (title, name) => {
    expect(safeFileName(title)).toBe(name);
  });

  it('shortens long names without cutting an emoji in half', () => {
    const name = safeFileName('📚'.repeat(500));
    expect(Array.from(name)).toEqual(Array(60).fill('📚'));
    expect(safeFileName('x'.repeat(500))).toHaveLength(60);
  });
});

describe('opening files', () => {
  it('removes the byte order mark and converts line endings', () => {
    expect(decodeDocument(bytes('\uFEFFa\r\nb\rc'))).toBe('a\nb\nc');
    expect(decodeDocument(new Uint8Array([0xff, 0xfe, 0x61, 0, 0x62, 0]))).toBe('ab');
  });

  it('rejects files that are not text', () => {
    expect(decodeDocument(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 1]))).toBeNull();
    expect(decodeDocument(new Uint8Array([0x61, 0xff, 0x62]))).toBeNull();
  });

  it('takes the title from the front matter or the file name', () => {
    expect(documentTitle('---\ntitle: "My Report"\ndate: x\n---\ntext', 'a.md')).toBe('My Report');
    expect(documentTitle('text\ntitle: no', 'Week 3.markdown')).toBe('Week 3');
    expect(documentTitle('---\nauthor: x\n---\n', 'notes.txt')).toBe('notes');
  });
});

describe('images in files', () => {
  const content = [
    '![a](mkimg://one)',
    '<img src="mkimg://one" width="10">',
    '![b][ref]',
    '[ref]: mkimg://two',
    '`![code](mkimg://one)`',
    '```\n![code](mkimg://two)\n```',
    '> ~~~\n> ![code](mkimg://two)\n> ~~~',
  ].join('\n');

  it('embeds stored images and turns them back into the same document', async () => {
    const store = new Map([['one', image('one', 'first')], ['two', image('two', 'second')]]);
    const out = await embedImages(content, (id) => store.get(id)?.blob);
    expect(out).toMatchObject({ embedded: 2, missing: 0 });
    expect(out.markdown).toContain(`![a](data:image/png;base64,${btoa('first')})`);
    expect(out.markdown).toContain('`![code](mkimg://one)`');
    expect(out.markdown).toContain('> ![code](mkimg://two)');

    const saved: string[] = [];
    const back = await extractDataImages(out.markdown, async (blob) => {
      const text = await blob.text();
      saved.push(text);
      return text === 'first' ? 'one' : 'two';
    });
    expect(back).toBe(content);
    expect(saved.sort()).toEqual(['first', 'second']);
  });

  it('leaves missing, unsupported and unreadable images alone', async () => {
    const source = '![x](mkimg://gone) ![y](data:image/svg+xml;base64,AAAA) ![z](data:image/png;base64,%%%)';
    expect(await embedImages(source, () => undefined)).toEqual({ markdown: source, embedded: 0, missing: 1 });
    expect(await extractDataImages(source, async () => 'id')).toBe(source);
  });
});

const backup = (): BackupData => ({
  documents: [doc('d1', '![a](mkimg://i1)')],
  images: [image('i1')],
  fonts: [{ name: 'My Font', createdAt: 1, blob: new Blob(['glyphs']) }],
  settings: { fontSize: 18 },
});
const empty = { documents: [], images: [], fonts: [] };

describe('backup and restore', () => {
  it('brings everything back', async () => {
    const { data, skipped } = parseBackup(await createBackup(backup()));
    expect(skipped).toBe(0);
    expect(data.documents).toEqual(backup().documents);
    expect(data.settings).toEqual({ fontSize: 18 });
    expect(await data.images[0].blob.text()).toBe('pixels');
    expect(await data.fonts[0].blob.text()).toBe('glyphs');
    expect(await planRestore(data, empty)).toMatchObject({ documents: [{ id: 'd1' }], images: [{ id: 'i1' }], fonts: [{ name: 'My Font' }] });
  });

  it('adds nothing when it is already there', async () => {
    const add = await planRestore(backup(), backup());
    expect(add).toEqual(empty);
  });

  it('overwrites nothing that differs, and keeps the image links right', async () => {
    const existing = { documents: [doc('d1', 'mine')], images: [image('i1', 'other')], fonts: [] };
    const add = await planRestore(backup(), existing);
    expect(add.images[0].id).not.toBe('i1');
    expect(add.documents[0].id).not.toBe('d1');
    expect(add.documents[0].content).toBe(`![a](mkimg://${add.images[0].id})`);

    const again = await planRestore(backup(), {
      documents: [...existing.documents, ...add.documents],
      images: [...existing.images, ...add.images],
      fonts: add.fonts,
    });
    expect(again).toEqual(empty);
  });

  it.each(['', '{', '[]', '{"app":"other"}', 'null'])('rejects %j', (text) => {
    expect(() => parseBackup(text)).toThrow('not a MKtoPDF backup');
  });

  it('skips entries that are not what they claim to be', async () => {
    const png = `data:image/png;base64,${btoa('x')}`;
    const { data, skipped } = parseBackup(JSON.stringify({
      app: 'mktopdf', format: 1,
      documents: [null, 5, { id: 'ok', title: 7, content: 'c' }, { id: '../x', title: 't', content: 'c' }, { id: 'n', title: 't', content: 9 }],
      images: [{ id: 'a b', data: png }, { id: 'svg', data: 'data:image/svg+xml;base64,AAAA' }, { id: 'url', data: 'https://example.com/x.png' },
        { id: 'big', data: `data:image/png;base64,${btoa('x'.repeat(5 * 1024 * 1024 + 1))}` }, { id: 'fine', data: png }],
      fonts: [{ name: '"<>', data: 'nonsense' }],
      settings: 'x',
    }));
    expect(data.documents).toEqual([expect.objectContaining({ id: 'ok', title: 'Untitled Document', content: 'c' })]);
    expect(data.images.map((i) => i.id)).toEqual(['fine']);
    expect(data.fonts).toEqual([]);
    expect(data.settings).toBeNull();
    expect(skipped).toBe(9);
  });
});
