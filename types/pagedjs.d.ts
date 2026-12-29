declare module 'pagedjs' {
  export class Handler {
    constructor(chunker: any, polisher: any, caller: any);
    chunker: any;
    polisher: any;
    caller: any;
  }
  export class Previewer {
    chunker: any;
    polisher: any;
    preview(content: Node | string, stylesheets: string[], renderTo: HTMLElement | null): Promise<any>;
  }
  export function registerHandlers(...handlers: Array<typeof Handler>): void;
}

declare module 'pagedjs/dist/paged.js' {
  export * from 'pagedjs';
}
