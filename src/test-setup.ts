import 'fake-indexeddb/auto';

// happy-dom has no Node.lookupNamespaceURI or Node.lookupPrefix. The EPUB
// parser uses them on package documents. This test-only shim reads the
// xmlns attributes on the element chain, as the DOM standard describes.
function elementOf(node: Node): Element | null {
  if (node.nodeType === 9) return (node as Document).documentElement;
  return node.nodeType === 1 ? (node as Element) : node.parentElement;
}

const proto = Node.prototype as Node & {
  lookupNamespaceURI?: (prefix: string | null) => string | null;
  lookupPrefix?: (namespace: string | null) => string | null;
};

if (typeof (document as Partial<Node>).lookupNamespaceURI !== 'function') {
  proto.lookupNamespaceURI = function lookupNamespaceURI(this: Node, prefix: string | null) {
    for (let el = elementOf(this); el; el = el.parentElement) {
      const name = prefix ? `xmlns:${prefix}` : 'xmlns';
      if (el.hasAttribute(name)) return el.getAttribute(name) || null;
      if (!prefix && el.namespaceURI && !el.prefix) return el.namespaceURI;
    }
    return null;
  };
}

if (typeof (document as Partial<Node>).lookupPrefix !== 'function') {
  proto.lookupPrefix = function lookupPrefix(this: Node, namespace: string | null) {
    if (!namespace) return null;
    for (let el = elementOf(this); el; el = el.parentElement) {
      for (const attr of Array.from(el.attributes)) {
        if (attr.name.startsWith('xmlns:') && attr.value === namespace) return attr.name.slice(6);
      }
    }
    return null;
  };
}
