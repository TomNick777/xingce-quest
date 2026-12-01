const BLOCKED_TAGS = new Set(['script', 'iframe', 'object', 'embed', 'style', 'form', 'meta', 'base', 'link']);

export function sanitizeHtml(html: string): string {
  if (!html) return '';
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  const walk = (root: ParentNode) => {
    const children = Array.from(root.children);
    for (const el of children) {
      const tag = el.tagName.toLowerCase();
      if (BLOCKED_TAGS.has(tag)) {
        el.remove();
        continue;
      }
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const val = attr.value.trim().toLowerCase();
        if (name.startsWith('on')) {
          el.removeAttribute(attr.name);
        } else if ((name === 'href' || name === 'src' || name === 'xlink:href') && (val.startsWith('javascript:') || val.startsWith('data:text/html'))) {
          el.removeAttribute(attr.name);
        }
      }
      walk(el);
    }
  };

  walk(doc.body);
  return doc.body.innerHTML;
}
