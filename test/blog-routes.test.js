const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { isBlogRoute, isInside, joinUrlPath, getBlogPostTitle, getBlogPostAssets } = require('../lib/blog-routes');

const SITE = path.join(path.sep, 'site');
const blogRoute = (sourceFilePath, id = 'default') => ({
  path: '/x',
  plugin: { name: 'docusaurus-plugin-content-blog', id },
  metadata: { sourceFilePath },
});
const blogPlugin = (options) => ({ name: 'docusaurus-plugin-content-blog', options: { id: 'default', ...options } });

test('isBlogRoute: decided by the plugin that owns the route', () => {
  assert.equal(isBlogRoute(blogRoute('blog/a.md')), true);
  assert.equal(isBlogRoute({ path: '/docs/a', plugin: { name: 'docusaurus-plugin-content-docs', id: 'default' } }), false);
  assert.equal(isBlogRoute({ path: '/docs/a', metadata: { sourceFilePath: 'blog/a.md' } }), false);
});

test('joinUrlPath: always one leading and one trailing slash', () => {
  assert.equal(joinUrlPath('/', 'blog'), '/blog/');
  assert.equal(joinUrlPath('/blog/', '/'), '/blog/');
  assert.equal(joinUrlPath('/', '/'), '/');
  assert.equal(joinUrlPath('/site/', 'news', '2024', 'launch'), '/site/news/2024/launch/');
});

test('getBlogPostAssets: default blog (routeBasePath "blog") publishes images under /blog/', () => {
  const assets = getBlogPostAssets({
    route: blogRoute('blog/post.md'),
    plugins: [blogPlugin({ path: 'blog', routeBasePath: 'blog' })],
    siteDir: SITE, baseUrl: '/',
  });
  assert.equal(assets.assetBase, '/blog/');
  assert.deepEqual(assets.imageDirs, [
    { source: path.join(SITE, 'blog', 'images'), urlPath: '/blog/images' },
    { source: path.join(SITE, 'blog', 'img'), urlPath: '/blog/img' },
  ]);
});

test('getBlogPostAssets: blog at the site root of a /blog/ baseUrl (routeBasePath "/", path "./blog")', () => {
  const assets = getBlogPostAssets({
    route: blogRoute('blog/post.md'),
    plugins: [blogPlugin({ path: './blog', routeBasePath: '/' })],
    siteDir: SITE, baseUrl: '/blog/',
  });
  assert.equal(assets.assetBase, '/blog/');
});

test('getBlogPostAssets: a post in a sub-folder keeps that folder in the URL', () => {
  const assets = getBlogPostAssets({
    route: blogRoute('blog/2024/launch/index.md'),
    plugins: [blogPlugin({ path: 'blog', routeBasePath: 'news' })],
    siteDir: SITE, baseUrl: '/',
  });
  assert.equal(assets.assetBase, '/news/2024/launch/');
  assert.equal(assets.imageDirs[0].source, path.join(SITE, 'blog', '2024', 'launch', 'images'));
  assert.equal(assets.imageDirs[0].urlPath, '/news/2024/launch/images');
});

test('getBlogPostAssets: a folder name with a space is encoded in the link, not in the copy destination', () => {
  const assets = getBlogPostAssets({
    route: blogRoute('blog/big launch/index.md'),
    plugins: [blogPlugin({ path: 'blog', routeBasePath: 'blog' })],
    siteDir: SITE, baseUrl: '/',
  });
  assert.equal(assets.assetBase, '/blog/big%20launch/');
  assert.equal(assets.imageDirs[0].urlPath, '/blog/big launch/images');
});

test('getBlogPostAssets: a second blog instance uses its own options', () => {
  const plugins = [
    blogPlugin({ path: 'blog', routeBasePath: 'blog' }),
    blogPlugin({ id: 'news', path: 'news-posts', routeBasePath: 'news' }),
  ];
  const assets = getBlogPostAssets({ route: blogRoute('news-posts/a.md', 'news'), plugins, siteDir: SITE, baseUrl: '/' });
  assert.equal(assets.assetBase, '/news/');
});

test('getBlogPostAssets: a translated post resolves against its i18n folder', () => {
  const localizationDir = path.join(SITE, 'i18n', 'fr');
  const assets = getBlogPostAssets({
    route: blogRoute('i18n/fr/docusaurus-plugin-content-blog/2024/post.md'),
    plugins: [blogPlugin({ path: 'blog', routeBasePath: 'blog' })],
    siteDir: SITE, baseUrl: '/fr/', localizationDir,
  });
  assert.equal(assets.assetBase, '/fr/blog/2024/');
  const named = getBlogPostAssets({
    route: blogRoute('i18n/fr/docusaurus-plugin-content-blog-news/2024/post.md', 'news'),
    plugins: [blogPlugin({ id: 'news', path: 'news-posts', routeBasePath: 'news' })],
    siteDir: SITE, baseUrl: '/fr/', localizationDir,
  });
  assert.equal(named.assetBase, '/fr/news/2024/');
});

test('getBlogPostAssets: without the plugin list it assumes the Docusaurus defaults', () => {
  const assets = getBlogPostAssets({ route: blogRoute('blog/post.md'), plugins: undefined, siteDir: SITE, baseUrl: '/' });
  assert.equal(assets.assetBase, '/blog/');
});

test('getBlogPostAssets: a source outside every known blog folder falls back to the blog root', () => {
  const assets = getBlogPostAssets({
    route: blogRoute('elsewhere/post.md'),
    plugins: [blogPlugin({ path: 'blog', routeBasePath: 'blog' })],
    siteDir: SITE, baseUrl: '/',
  });
  assert.equal(assets.assetBase, '/blog/');
});

test('getBlogPostTitle: the parsed title of the post with this permalink, from the owning instance', () => {
  const plugins = [
    { ...blogPlugin({}), content: { blogPosts: [{ metadata: { permalink: '/blog/a', title: ' Parsed A ' } }] } },
    { ...blogPlugin({ id: 'news' }), content: { blogPosts: [{ metadata: { permalink: '/blog/a', title: 'News A' } }] } },
  ];
  assert.equal(getBlogPostTitle({ route: { ...blogRoute('blog/a.md'), path: '/blog/a' }, plugins }), 'Parsed A');
  assert.equal(getBlogPostTitle({ route: { ...blogRoute('news/a.md', 'news'), path: '/blog/a' }, plugins }), 'News A');
  assert.equal(getBlogPostTitle({ route: { ...blogRoute('blog/b.md'), path: '/blog/b' }, plugins }), '');
});

test('getBlogPostTitle: matched by source file first, then by permalink whatever its trailing slash', () => {
  const posts = [
    { metadata: { source: '@site/blog/a.md', permalink: '/blog/other', title: 'By source' } },
    { metadata: { source: '@site/blog/b.md', permalink: '/blog/b', title: 'By permalink' } },
  ];
  const plugins = [{ ...blogPlugin({}), content: { blogPosts: posts } }];
  assert.equal(getBlogPostTitle({ route: { ...blogRoute('blog/a.md'), path: '/blog/a/' }, plugins }), 'By source');
  assert.equal(getBlogPostTitle({ route: { ...blogRoute('blog/moved.md'), path: '/blog/b/' }, plugins }), 'By permalink');
  assert.equal(getBlogPostTitle({ route: { ...blogRoute('blog/moved.md'), path: '/blog/bb/' }, plugins }), '');
});

test('getBlogPostTitle: a multi-line title becomes one line', () => {
  const plugins = [{ ...blogPlugin({}), content: { blogPosts: [{ metadata: { source: '@site/blog/a.md', title: 'Spring\n\nLaunch' } }] } }];
  assert.equal(getBlogPostTitle({ route: { ...blogRoute('blog/a.md'), path: '/blog/a' }, plugins }), 'Spring Launch');
});

test('getBlogPostTitle: no plugin list, no content or a non-string title gives an empty string', () => {
  const route = { ...blogRoute('blog/a.md'), path: '/blog/a' };
  assert.equal(getBlogPostTitle({ route, plugins: undefined }), '');
  assert.equal(getBlogPostTitle({ route, plugins: [blogPlugin({})] }), '');
  assert.equal(getBlogPostTitle({ route, plugins: [{ ...blogPlugin({}), content: { blogPosts: [{ metadata: { permalink: '/blog/a', title: 42 } }] } }] }), '');
});

test('isInside: the directory itself and anything below it, nothing beside or above it', () => {
  const dir = path.join(path.sep, 'out', 'build');
  assert.equal(isInside(dir, dir), true);
  assert.equal(isInside(dir, path.join(dir, 'blog', 'a.md')), true);
  assert.equal(isInside(dir, path.join(dir, '..', 'index.md')), false);
  assert.equal(isInside(dir, path.join(path.sep, 'out', 'build-other', 'a.md')), false);
  assert.equal(isInside(dir, path.join(dir, '..build', 'a.md')), true);
});
