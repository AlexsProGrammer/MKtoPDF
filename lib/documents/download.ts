import { safeFileName } from './files';

export function downloadFile(content: string, fileName: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const downloadMarkdown = (content: string, title: string) =>
  downloadFile(content, `${safeFileName(title)}.md`, 'text/markdown');
