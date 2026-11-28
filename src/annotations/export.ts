import type { AnnotationRecord } from '../library/db';

export interface ExportInput {
  title: string;
  author: string;
  /** The export date as YYYY-MM-DD. */
  exported: string;
  annotations: readonly AnnotationRecord[];
  /** Compare two CFIs in book order. */
  compare: (a: string, b: string) => number;
  /** Format a fraction (0 to 1) as a percentage, for example "42%". */
  formatPercent: (fraction: number) => string;
}

/** A YAML double-quoted string. */
export function yamlString(value: string): string {
  let out = '';
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    if (ch === '\\') out += '\\\\';
    else if (ch === '"') out += '\\"';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '';
    else if (ch === '\t') out += '\\t';
    else if (code < 0x20 || code === 0x7f) out += `\\x${code.toString(16).padStart(2, '0')}`;
    else out += ch;
  }
  return `"${out}"`;
}

/** A Markdown block quote. Line breaks stay inside the quote. */
export function blockQuote(text: string): string {
  return text
    .replace(/\r\n|\r/g, '\n')
    .trim()
    .split('\n')
    .map((line) => (line.trim() ? `> ${line.trimEnd()}` : '>'))
    .join('\n');
}

/** Today's date as YYYY-MM-DD in local time. */
export function isoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Build the Markdown notes file for one book (SPEC 5.5). Highlights and
 * bookmarks are in book order; each chapter with highlights gets one `##`
 * heading. Pure function.
 */
export function exportMarkdown(input: ExportInput): string {
  const sorted = [...input.annotations].sort((a, b) => input.compare(a.cfi, b.cfi) || a.createdAt - b.createdAt);
  const highlights = sorted.filter((item) => item.type === 'highlight');
  const bookmarks = sorted.filter((item) => item.type === 'bookmark');

  const lines: string[] = [
    '---',
    `title: ${yamlString(input.title)}`,
    `author: ${yamlString(input.author)}`,
    `exported: ${input.exported}`,
    `highlights: ${highlights.length}`,
    `bookmarks: ${bookmarks.length}`,
    '---',
    '',
    `# ${input.title}`,
    '',
  ];
  if (input.author) lines.push(`*${input.author}*`, '');

  let chapter: string | null = null;
  for (const item of highlights) {
    const label = item.sectionLabel.trim();
    if (label !== chapter) {
      chapter = label;
      if (label) lines.push(`## ${label}`, '');
    }
    lines.push(blockQuote(item.text), '');
    if (item.note.trim()) lines.push(item.note.replace(/\r\n|\r/g, '\n').trim(), '');
  }

  if (bookmarks.length) {
    lines.push('## Bookmarks', '');
    for (const item of bookmarks) {
      const percent = input.formatPercent(item.fraction);
      lines.push(item.sectionLabel.trim() ? `- ${item.sectionLabel.trim()} — ${percent}` : `- ${percent}`);
    }
    lines.push('');
  }

  return `${lines.join('\n').replace(/\n+$/, '')}\n`;
}

/** `<title> - notes.md`, without characters that a file system forbids. */
export function exportFileName(title: string): string {
  const clean = Array.from(title)
    .filter((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      return code >= 0x20 && code !== 0x7f && !'<>:"/\\|?*'.includes(ch);
    })
    .join('')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+|[\s.]+$/g, '')
    .slice(0, 120)
    .trim();
  return `${clean || 'book'} - notes.md`;
}
