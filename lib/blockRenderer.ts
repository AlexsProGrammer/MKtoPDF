/** Keeps a container in step with a list of HTML blocks and only builds the blocks that are new. */
export class BlockRenderer {
  private built = new Map<string, Node[][]>();
  private run = 0;

  constructor(private readonly container: HTMLElement) {}

  /**
   * `keyOf` must cover everything the finished elements depend on. `build` changes the
   * block in place, off screen, and returns false if the result must not be reused.
   * Resolves to false if a newer update replaced this one.
   */
  async update(
    blocks: string[],
    keyOf: (block: string) => string,
    build: (wrapper: HTMLElement) => Promise<boolean>,
  ): Promise<boolean> {
    const run = ++this.run;
    // Identical blocks each need their own elements.
    const available = new Map(Array.from(this.built, ([key, groups]) => [key, [...groups]]));
    const next = new Map<string, Node[][]>();
    const nodes: Node[] = [];

    for (const [index, block] of blocks.entries()) {
      let key = keyOf(block);
      let group = available.get(key)?.shift();
      if (!group) {
        const wrapper = document.createElement('div');
        wrapper.innerHTML = block;
        const reusable = await build(wrapper);
        if (run !== this.run) return false;
        group = Array.from(wrapper.childNodes);
        // A key that no block can produce, so that it is built again next time.
        if (!reusable) key = `\0${index}`;
      }
      const groups = next.get(key);
      if (groups) groups.push(group);
      else next.set(key, [group]);
      nodes.push(...group);
    }
    this.commit(nodes);
    this.built = next;
    return true;
  }

  /** Changes the container in one go and leaves elements that stay where they are. */
  private commit(nodes: Node[]) {
    const wanted = new Set(nodes);
    // Removed first: otherwise everything after a deleted block would be moved.
    for (const child of Array.from(this.container.childNodes)) {
      if (!wanted.has(child)) child.remove();
    }
    let cursor = this.container.firstChild;
    for (const node of nodes) {
      if (node === cursor) cursor = node.nextSibling;
      else this.container.insertBefore(node, cursor);
    }
  }
}
