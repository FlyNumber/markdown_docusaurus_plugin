// Blog posts are recognised by the plugin that owns their route. Docusaurus
// stamps every route with `plugin: { name, id }` and hands postBuild the loaded
// plugins, so the blog's URL prefix and content folder come from the blog
// plugin's own options: nothing to configure here.
const path = require('path');

const BLOG_PLUGIN_NAME = 'docusaurus-plugin-content-blog';
const IMAGE_DIR_NAMES = ['images', 'img'];

function isBlogRoute(route) {
  return route.plugin?.name === BLOG_PLUGIN_NAME;
}

// '/' + 'blog' → '/blog/', '/blog/' + '/' → '/blog/', '/' + '/' → '/'
function joinUrlPath(...parts) {
  const segments = parts.join('/').split('/').filter(Boolean);
  return segments.length ? `/${segments.join('/')}/` : '/';
}

function isInside(dir, target) {
  const rel = path.relative(dir, target);
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
}

// The blog plugin instance that owns a route (blogs can have several instances).
function findBlogPlugin(route, plugins) {
  const id = route.plugin?.id ?? 'default';
  return (plugins || []).find(
    plugin => plugin.name === BLOG_PLUGIN_NAME && (plugin.options?.id ?? 'default') === id
  );
}

const withoutTrailingSlash = (urlPath) => String(urlPath ?? '').replace(/\/+$/, '');

// The post's title as Docusaurus parsed it (front matter with full YAML rules,
// else the content heading, else the file name): what the page shows as its
// <h1>. '' when the blog plugin's content is not available.
// The post is found by its source file ("@site/blog/a.md" in the metadata);
// its permalink is the second key, compared without the trailing slash because
// Docusaurus applies the site's trailingSlash setting to routes only.
function getBlogPostTitle({ route, plugins }) {
  const posts = findBlogPlugin(route, plugins)?.content?.blogPosts;
  if (!Array.isArray(posts)) return '';
  const source = `@site/${route.metadata?.sourceFilePath}`;
  const post =
    posts.find(item => item?.metadata?.source === source) ||
    posts.find(item => item?.metadata?.permalink &&
      withoutTrailingSlash(item.metadata.permalink) === withoutTrailingSlash(route.path));
  const title = post?.metadata?.title;
  // A multi-line YAML title is still one heading and one link label
  return typeof title === 'string' ? title.replace(/\s+/g, ' ').trim() : '';
}

// Where one blog post's image folders are served from and copied to.
// A post's `images/` (or `img/`) folder is published once, at the blog's URL
// prefix plus the post's folder inside the blog directory, e.g.
//   blog/images/a.png          → /blog/images/a.png
//   blog/2024/launch/img/a.png → /blog/2024/launch/img/a.png
// Returns { assetBase } (a URL ending in "/") and { imageDirs } as
// [{ source, urlPath }] for the copy step.
function getBlogPostAssets({ route, plugins, siteDir, baseUrl, localizationDir }) {
  const id = route.plugin?.id ?? 'default';
  const blogPlugin = findBlogPlugin(route, plugins);
  // Docusaurus' own defaults, for the case the plugin list is not available
  const contentOption = blogPlugin?.options?.path ?? 'blog';
  const routeBasePath = blogPlugin?.options?.routeBasePath ?? 'blog';

  const sourceDir = path.dirname(path.join(siteDir, route.metadata.sourceFilePath));
  // A translated post lives under i18n/<locale>/docusaurus-plugin-content-blog[-<id>]/
  const roots = [path.resolve(siteDir, contentOption)];
  if (localizationDir) {
    roots.push(path.join(localizationDir, id === 'default' ? BLOG_PLUGIN_NAME : `${BLOG_PLUGIN_NAME}-${id}`));
  }
  const root = roots.find(dir => isInside(dir, sourceDir));
  const relDir = root ? path.relative(root, sourceDir).split(path.sep).filter(Boolean) : [];

  // `assetBase` goes into markdown links, so folder names are URL-encoded there;
  // `urlPath` names the copy destination and keeps them as they are on disk.
  const copyBase = joinUrlPath(baseUrl, routeBasePath, ...relDir);
  return {
    assetBase: joinUrlPath(baseUrl, routeBasePath, ...relDir.map(encodeURIComponent)),
    imageDirs: IMAGE_DIR_NAMES.map(name => ({
      source: path.join(sourceDir, name),
      urlPath: `${copyBase}${name}`,
    })),
  };
}

module.exports = { BLOG_PLUGIN_NAME, isBlogRoute, isInside, joinUrlPath, getBlogPostTitle, getBlogPostAssets };
