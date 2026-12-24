const test = require('node:test');
const assert = require('node:assert/strict');
const {
  isDocsPage, findInjectionHeader,
  DOCS_HEADER_SELECTOR, BLOG_POST_TITLE_SELECTOR, BLOG_POST_BODY_SELECTOR,
} = require('../lib/injection-target');

// A document that answers only the selectors it was given.
function fakeDocument(matches) {
  return { querySelector: (selector) => matches[selector] ?? null };
}
// <article><header><h1/></header>…</article>; `body` is what the article finds
// for its own .markdown child.
function fakeTitle(header, body) {
  header.parentElement = { querySelector: (selector) => (selector === BLOG_POST_BODY_SELECTOR ? body : null) };
  return { closest: (selector) => (selector === 'header' ? header : null) };
}
const docsHeader = { name: 'docs header' };
const postHeader = { name: 'post header' };
const pageHeader = { name: 'standalone page header' };

const docsDom = fakeDocument({ [DOCS_HEADER_SELECTOR]: docsHeader });
const postDom = fakeDocument({ [BLOG_POST_TITLE_SELECTOR]: fakeTitle(postHeader, { name: 'post body' }) });
const pageDom = fakeDocument({ [BLOG_POST_TITLE_SELECTOR]: fakeTitle(pageHeader, null) }); // src/pages/*.md
const listDom = fakeDocument({}); // list, tag and archive pages: <h2> items, no post <h1>

test('selectors: docs header inside .markdown, blog post title as an h1 in a header directly under article', () => {
  assert.equal(DOCS_HEADER_SELECTOR, 'article .markdown header');
  assert.equal(BLOG_POST_TITLE_SELECTOR, 'article > header h1');
  assert.equal(BLOG_POST_BODY_SELECTOR, ':scope > #__blog-post-container');
});

test('isDocsPage: prefix match, the bare prefix without its slash, and "/" for everything', () => {
  assert.equal(isDocsPage('/docs/intro', '/docs/'), true);
  assert.equal(isDocsPage('/docs', '/docs/'), true);
  assert.equal(isDocsPage('/blog/post', '/docs/'), false);
  assert.equal(isDocsPage('/anything', '/'), true);
});

test('findInjectionHeader: a docs page under docsPath gets the docs header', () => {
  assert.equal(findInjectionHeader(docsDom, { docsPage: true, blog: true }), docsHeader);
  assert.equal(findInjectionHeader(docsDom, { docsPage: true, blog: false }), docsHeader);
});

test('findInjectionHeader: a docs-shaped page outside docsPath gets nothing, as in 2.4.0', () => {
  assert.equal(findInjectionHeader(docsDom, { docsPage: false, blog: true }), null);
});

test('findInjectionHeader: a blog post page gets the header that holds its h1, wherever the blog lives', () => {
  assert.equal(findInjectionHeader(postDom, { docsPage: false, blog: true }), postHeader);
  assert.equal(findInjectionHeader(postDom, { docsPage: true, blog: true }), postHeader); // docsPath: '/'
});

test('findInjectionHeader: blog: false switches the blog header off', () => {
  assert.equal(findInjectionHeader(postDom, { docsPage: false, blog: false }), null);
  assert.equal(findInjectionHeader(postDom, { docsPage: true, blog: false }), null);
});

test('findInjectionHeader: blog list, tag and archive pages get nothing', () => {
  assert.equal(findInjectionHeader(listDom, { docsPage: false, blog: true }), null);
  assert.equal(findInjectionHeader(listDom, { docsPage: true, blog: true }), null);
});

test('findInjectionHeader: a standalone markdown page has the same header but no post body container, so it gets nothing', () => {
  assert.equal(findInjectionHeader(pageDom, { docsPage: false, blog: true }), null);
  assert.equal(findInjectionHeader(pageDom, { docsPage: true, blog: true }), null);
});
