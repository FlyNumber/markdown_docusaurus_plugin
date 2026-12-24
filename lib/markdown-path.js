function getMarkdownUrl(routePath) {
  return routePath.endsWith('/')
    ? routePath + 'index.md'
    : routePath + '.md';
}

// Where Docusaurus writes the HTML for a route, following its trailingSlash rules.
function getHtmlOutputPath(routePath, trailingSlash) {
  if (/\.html?$/i.test(routePath)) return routePath; // Docusaurus keeps explicit .html/.htm paths
  if (routePath.endsWith('/')) return routePath + 'index.html';
  if (trailingSlash === false) return routePath + '.html';
  return routePath + '/index.html';
}

// The same page in its other trailing-slash form (/a/b/ <-> /a/b). Null when
// there is none: the root path, or a route that names an .html file.
function getOtherSlashForm(routePath) {
  if (/\.html?$/i.test(routePath)) return null;
  if (!routePath.endsWith('/')) return routePath + '/';
  const trimmed = routePath.slice(0, -1);
  return trimmed === '' ? null : trimmed;
}

module.exports = { getMarkdownUrl, getHtmlOutputPath, getOtherSlashForm };
