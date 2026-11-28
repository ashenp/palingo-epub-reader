/**
 * Book content clean-up. The extension page CSP is the main guard; these
 * functions remove scripts and remote references before they reach the
 * frame, so a hostile book makes no request and logs no CSP error.
 */

const REMOTE_URL = /^\s*(?:https?:|ftp:|\/\/)/i;
const SCRIPT_TYPE = /(?:java|ecma)script|^module$/i;

/** True for a URL that points outside the book. */
export function isRemoteUrl(value: string | null | undefined): boolean {
  return typeof value === 'string' && REMOTE_URL.test(value);
}

/** Replace `url(http…)` and remote `@import` in CSS text with nothing. */
export function stripRemoteCss(css: string): string {
  return css
    .replace(/@import\s+(?:url\(\s*)?["']?\s*(?:https?:|\/\/)[^;]*;?/gi, '')
    .replace(/url\(\s*["']?\s*(?:https?:|ftp:|\/\/)[^)]*\)/gi, 'none');
}

const URL_ATTRIBUTES = ['src', 'poster', 'data', 'background', 'srcset', 'action', 'formaction'];
/** Attributes that make the browser send a request on a click, outside `connect-src` and the click handler. */
const REQUEST_ATTRIBUTES = ['ping', 'attributionsrc'];

/**
 * Remove scripts, event handler attributes, and remote resource references
 * from a parsed book document. Links (`<a href>`) stay, because the reader
 * opens external links only after a click.
 */
export function sanitizeDocument(doc: Document): void {
  for (const el of Array.from(doc.querySelectorAll('script, iframe, object, embed, frame, frameset, base, form'))) {
    el.remove();
  }
  for (const el of Array.from(doc.querySelectorAll('meta[http-equiv]'))) el.remove();
  for (const el of Array.from(doc.querySelectorAll('link'))) {
    const href = el.getAttribute('href');
    const rel = (el.getAttribute('rel') ?? '').toLowerCase();
    if (isRemoteUrl(href) || /(?:pre(?:fetch|load|connect)|dns-prefetch|modulepreload)/.test(rel)) el.remove();
  }
  for (const el of Array.from(doc.querySelectorAll('*'))) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on') || REQUEST_ATTRIBUTES.includes(name)) {
        el.removeAttribute(attr.name);
        continue;
      }
      if (URL_ATTRIBUTES.includes(name)) {
        if (name === 'srcset') {
          if (attr.value.split(',').some((part) => isRemoteUrl(part.trim().split(/\s+/)[0]))) {
            el.removeAttribute(attr.name);
          }
        } else if (isRemoteUrl(attr.value) || /^\s*javascript:/i.test(attr.value)) {
          el.removeAttribute(attr.name);
        }
        continue;
      }
      if ((name === 'href' || name === 'xlink:href') && el.localName !== 'a') {
        if (isRemoteUrl(attr.value)) el.removeAttribute(attr.name);
        continue;
      }
      if ((name === 'href' || name === 'xlink:href') && /^\s*javascript:/i.test(attr.value)) {
        el.removeAttribute(attr.name);
        continue;
      }
      if (name === 'style' && /url\(|@import/i.test(attr.value)) {
        el.setAttribute(attr.name, stripRemoteCss(attr.value));
      }
    }
  }
  for (const el of Array.from(doc.querySelectorAll('style'))) {
    if (el.textContent) el.textContent = stripRemoteCss(el.textContent);
  }
}

/** Clean an (X)HTML or SVG string. Returns the input when it cannot be parsed. */
export function sanitizeMarkup(markup: string, type: string): string {
  const parsed = new DOMParser().parseFromString(markup, type as DOMParserSupportedType);
  if (parsed.querySelector('parsererror')) return markup;
  sanitizeDocument(parsed);
  return new XMLSerializer().serializeToString(parsed);
}

/** True for a media type that a book may use for script. */
export function isScriptType(type: string): boolean {
  return SCRIPT_TYPE.test(type);
}

/** Remove white space left at the end of a note, for example before a removed backlink. */
function trimEnd(node: Node): void {
  for (let last = node.lastChild; last; last = node.lastChild) {
    if (last.nodeType === 3) {
      const text = (last.textContent ?? '').replace(/\s+$/, '');
      if (text) {
        last.textContent = text;
        return;
      }
      node.removeChild(last);
    } else {
      trimEnd(last);
      return;
    }
  }
}

const NOTE_ALLOWED = new Set([
  'p',
  'em',
  'i',
  'b',
  'strong',
  'span',
  'sup',
  'sub',
  'br',
  'small',
  'cite',
  'q',
  'abbr',
  'code',
]);

/** Text of a "back to the text" link: only arrows, variation selectors, and white space. */
const ARROW_ONLY = /^(?:\s|[\u2190-\u21FF\u2934\u2935\u2B05-\u2B07]|\uFE0E|\uFE0F)+$/u;

/** True for a backlink from a note to its reference (Standard Ebooks and DPUB-ARIA markup). */
export function isBacklink(el: Element): boolean {
  const tokens = (name: string) => (el.getAttribute(name) ?? '').toLowerCase().split(/\s+/);
  if (tokens('epub:type').includes('backlink') || tokens('role').includes('doc-backlink')) return true;
  const type = el.getAttributeNS?.('http://www.idpf.org/2007/ops', 'type');
  if (type?.toLowerCase().split(/\s+/).includes('backlink')) return true;
  return el.localName.toLowerCase() === 'a' && ARROW_ONLY.test(el.textContent ?? '') && Boolean(el.textContent?.trim());
}

/**
 * Copy a footnote element into a clean element of the host document. Only
 * text and simple inline formatting stay. No attribute is copied. Backlinks
 * (an arrow back to the reference) are left out.
 */
export function cloneNoteContent(source: Element, target: Document): HTMLElement {
  const root = target.createElement('div');
  const walk = (from: Node, to: Node): void => {
    for (const child of Array.from(from.childNodes)) {
      if (child.nodeType === 3) {
        to.appendChild(target.createTextNode(child.textContent ?? ''));
      } else if (child.nodeType === 1) {
        const name = (child as Element).localName.toLowerCase();
        if (name === 'script' || name === 'style') continue;
        if (isBacklink(child as Element)) continue;
        if (NOTE_ALLOWED.has(name)) {
          const copy = target.createElement(name);
          to.appendChild(copy);
          walk(child, copy);
        } else if (/^(div|li|aside|section|blockquote|dd|dt|h\d)$/.test(name)) {
          const copy = target.createElement('p');
          to.appendChild(copy);
          walk(child, copy);
        } else {
          walk(child, to);
        }
      }
    }
  };
  walk(source, root);
  trimEnd(root);
  return root;
}
