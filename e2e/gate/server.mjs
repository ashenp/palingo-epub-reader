import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const book = readFileSync(new URL('../../test-results/fixtures/plain.epub', import.meta.url));
export function start() {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const url = new URL(req.url, 'http://x');
      if (url.pathname === '/cors/book.epub') {
        res.writeHead(200, { 'Content-Type': 'application/epub+zip', 'Access-Control-Allow-Origin': '*' });
        res.end(book);
        return;
      }
      if (url.pathname === '/plain/book.epub') {
        res.writeHead(200, {
          'Content-Type': 'application/epub+zip',
          'Content-Disposition': 'attachment; filename="plain.epub"',
        });
        res.end(book);
        return;
      }
      if (url.pathname === '/page.html') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<a id="l" href="/plain/book.epub">book</a>');
        return;
      }
      res.writeHead(404);
      res.end('no');
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}
