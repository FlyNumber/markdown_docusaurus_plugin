// Where theme/Root.js puts the dropdown. Kept free of React so the selectors
// and their precedence are testable.

// Docs pages: the title header inside the markdown container.
const DOCS_HEADER_SELECTOR = 'article .markdown header';

// Blog post pages: the classic theme renders the post as
// <article><header><h1>…</h1>…</header><div id="__blog-post-container" class="markdown">…, so the header is
// a direct child of <article> (on docs it sits inside .markdown) and the title
// is an <h1> (items on list, tag and author pages use <h2>). This is read from
// the DOM rather than from the <html> page class because that class is updated
// after the article is swapped on client-side navigation.
const BLOG_POST_TITLE_SELECTOR = 'article > header h1';

// A standalone markdown page (src/pages/*.md) also renders <article><header><h1>,
// with its content straight inside <article>. Only a post page keeps its body
// beside the header in the container the theme marks with this id (the same
// hook Docusaurus' feed generator relies on; list items do not carry it).
const BLOG_POST_BODY_SELECTOR = ':scope > #__blog-post-container';

function isDocsPage(pathname, docsPath) {
  return docsPath === '/' || pathname.startsWith(docsPath) || pathname === docsPath.slice(0, -1);
}

function findBlogPostHeader(doc) {
  const title = doc.querySelector(BLOG_POST_TITLE_SELECTOR);
  const header = title ? title.closest('header') : null;
  const article = header ? header.parentElement : null;
  return article && article.querySelector(BLOG_POST_BODY_SELECTOR) ? header : null;
}

// The header to inject into, or null when this page gets no dropdown.
function findInjectionHeader(doc, { docsPage, blog }) {
  return (docsPage && doc.querySelector(DOCS_HEADER_SELECTOR)) || (blog && findBlogPostHeader(doc)) || null;
}

module.exports = {
  DOCS_HEADER_SELECTOR,
  BLOG_POST_TITLE_SELECTOR,
  BLOG_POST_BODY_SELECTOR,
  isDocsPage,
  findBlogPostHeader,
  findInjectionHeader,
};
