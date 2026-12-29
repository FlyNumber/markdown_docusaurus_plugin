const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const plugin = require('../index');

const HTML = '<!doctype html><html><head><title>t</title></head><body></body></html>';
const BLOG = 'docusaurus-plugin-content-blog';
const DOCS = 'docusaurus-plugin-content-docs';

const POST_ONE = '---\ntitle: First Post\nslug: first/\n---\n\nHello.\n\n<!-- truncate -->\n\n![Shot](./images/shot.png)\n\n:::note\nA note.\n:::\n';
const POST_TWO = '---\ntitle: "Second: Post"\n---\n\n<TwitterTweetEmbed tweetId="42" />\n';
const DOC = '---\ntitle: Intro Title\n---\n\n<!-- truncate -->\n\n:::note\nStays as written.\n:::\n\n![Pic](./img/pic.png)\n';

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

// A site with one doc and two blog posts. `blogBase` is the blog's URL prefix
// below baseUrl ('' when the blog is the site root); `slash` appends the
// trailing slash Docusaurus adds under trailingSlash: true.
function makeSite({ baseUrl = '/', routeBasePath = 'blog', trailingSlash, withDocs = true }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mdsp-blog-'));
  const siteDir = path.join(root, 'site');
  const outDir = path.join(root, 'build');
  const slash = trailingSlash === true ? '/' : '';
  const blogBase = routeBasePath === '/' ? '' : `${routeBasePath}/`;
  const html = (rel) => write(
    trailingSlash === false ? path.join(outDir, `${rel}.html`) : path.join(outDir, rel, 'index.html'),
    HTML
  );

  write(path.join(siteDir, 'blog', 'first.md'), POST_ONE);
  write(path.join(siteDir, 'blog', 'second.md'), POST_TWO);
  write(path.join(siteDir, 'blog', 'images', 'shot.png'), 'png');
  write(path.join(siteDir, 'blog', 'img', 'logo.png'), 'png');
  html(`${blogBase}first`);
  html(`${blogBase}second`);
  const routes = [
    { path: `${baseUrl}${blogBase}first${slash}`, plugin: { name: BLOG, id: 'default' }, metadata: { sourceFilePath: 'blog/first.md' } },
    { path: `${baseUrl}${blogBase}second${slash}`, plugin: { name: BLOG, id: 'default' }, metadata: { sourceFilePath: 'blog/second.md' } },
    { path: `${baseUrl}${blogBase}archive${slash}`, plugin: { name: BLOG, id: 'default' } },
  ];
  if (withDocs) {
    write(path.join(siteDir, 'docs', 'intro.md'), DOC);
    write(path.join(siteDir, 'docs', 'img', 'pic.png'), 'png');
    html('docs/intro');
    routes.unshift({ path: `${baseUrl}docs/intro${slash}`, plugin: { name: DOCS, id: 'default' }, metadata: { sourceFilePath: 'docs/intro.md' } });
  }
  const plugins = [
    { name: BLOG, options: { id: 'default', path: 'blog', routeBasePath } },
    { name: DOCS, options: { id: 'default', path: 'docs', routeBasePath: 'docs' } },
  ];
  const siteConfig = { url: 'https://ex.test', title: 'Ex', tagline: '', baseUrl, trailingSlash };
  return { siteDir, outDir, routes, plugins, siteConfig, baseUrl };
}

async function run(site, rawOptions = {}) {
  const options = plugin.validateOptions({ options: rawOptions });
  const instance = plugin({ siteDir: site.siteDir, siteConfig: site.siteConfig }, options);
  const log = console.log; const err = console.error;
  console.log = () => {}; console.error = () => {};
  try {
    await instance.postBuild({
      outDir: site.outDir, routes: site.routes, baseUrl: site.baseUrl,
      siteConfig: site.siteConfig, plugins: site.plugins,
    });
  } finally {
    console.log = log; console.error = err;
  }
}

const read = (site, rel) => fs.readFileSync(path.join(site.outDir, rel), 'utf8');
const exists = (site, rel) => fs.existsSync(path.join(site.outDir, rel));
function listFiles(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true })
    .flatMap(entry => entry.isDirectory()
      ? listFiles(path.join(dir, entry.name), base)
      : [path.relative(base, path.join(dir, entry.name))])
    .sort();
}

test('blog: posts on a default site get cleaned twins in both slash forms, one copy of images/, and a Blog section', async () => {
  const site = makeSite({});
  await run(site);

  const first = '# First Post\n\nHello.\n\n![Shot](/blog/images/shot.png)\n\n**Note**\n> A note.\n';
  assert.equal(read(site, 'blog/first.md'), first);
  assert.equal(read(site, 'blog/first/index.md'), first);
  assert.equal(read(site, 'blog/second.md'), '# Second: Post\n\n[Twitter Post](https://twitter.com/i/status/42)\n');
  assert.equal(read(site, 'blog/second/index.md'), read(site, 'blog/second.md'));

  assert.equal(read(site, 'blog/images/shot.png'), 'png');
  assert.equal(read(site, 'blog/img/logo.png'), 'png');
  assert.ok(!exists(site, 'blog/first/images'), 'images are not copied once per post');

  // Only the route's own form is advertised
  assert.ok(read(site, 'blog/first/index.html').includes('<link rel="alternate" type="text/markdown" href="https://ex.test/blog/first.md"></head>'));
  assert.equal(
    read(site, 'llms.txt'),
    '# Ex\n\n## Docs\n\n- [Intro Title](https://ex.test/docs/intro.md)\n\n## Blog\n\n- [First Post](https://ex.test/blog/first.md)\n- [Second: Post](https://ex.test/blog/second.md)\n'
  );
});

test('blog: a blog-only site under baseUrl /blog/ with trailing slashes (routeBasePath "/")', async () => {
  const site = makeSite({ baseUrl: '/blog/', routeBasePath: '/', trailingSlash: true, withDocs: false });
  await run(site);

  // Routes are /blog/first/ and /blog/second/; the build directory is the baseUrl root.
  assert.deepEqual(listFiles(site.outDir), [
    'first.md', 'first/index.html', 'first/index.md',
    'images/shot.png', 'img/logo.png', 'llms.txt',
    'second.md', 'second/index.html', 'second/index.md',
  ]);
  assert.equal(read(site, 'first/index.md'), '# First Post\n\nHello.\n\n![Shot](/blog/images/shot.png)\n\n**Note**\n> A note.\n');
  assert.equal(read(site, 'first.md'), read(site, 'first/index.md'));
  assert.ok(read(site, 'first/index.html').includes('href="https://ex.test/blog/first/index.md"'));
  assert.equal(
    read(site, 'llms.txt'),
    '# Ex\n\n## Blog\n\n- [First Post](https://ex.test/blog/first/index.md)\n- [Second: Post](https://ex.test/blog/second/index.md)\n'
  );
});

test('blog: trailingSlash false links the .md form and still writes the index.md form', async () => {
  const site = makeSite({ trailingSlash: false, withDocs: false });
  await run(site);
  assert.ok(read(site, 'blog/first.html').includes('href="https://ex.test/blog/first.md"'));
  assert.equal(read(site, 'blog/first/index.md'), read(site, 'blog/first.md'));
});

test('blog: the docs page on the same site is written exactly as on a docs-only site', async () => {
  const mixed = makeSite({});
  await run(mixed);
  const docsOnly = makeSite({});
  docsOnly.routes = docsOnly.routes.filter(route => route.plugin.name === DOCS);
  await run(docsOnly);

  const doc = '<!-- truncate -->\n\n:::note\nStays as written.\n:::\n\n![Pic](/docs/img/pic.png)\n';
  assert.equal(read(mixed, 'docs/intro.md'), doc);
  assert.equal(read(docsOnly, 'docs/intro.md'), doc);
  assert.equal(read(mixed, 'docs/intro/index.html'), read(docsOnly, 'docs/intro/index.html'));
  assert.equal(read(mixed, 'docs/img/pic.png'), 'png');
  assert.equal(read(mixed, 'docs/intro/index.md'), doc);
  assert.equal(read(docsOnly, 'docs/intro/index.md'), doc);
  // and the docs-only site has no trace of the blog
  assert.equal(read(docsOnly, 'llms.txt'), '# Ex\n\n## Docs\n\n- [Intro Title](https://ex.test/docs/intro.md)\n');
  assert.deepEqual(listFiles(docsOnly.outDir).filter(file => file.endsWith('.md')), ['docs/intro.md', 'docs/intro/index.md']);
});

test('blog: false leaves blog posts out entirely', async () => {
  const site = makeSite({});
  await run(site, { blog: false });
  assert.deepEqual(listFiles(site.outDir).filter(file => file.endsWith('.md')), ['docs/intro.md', 'docs/intro/index.md']);
  assert.ok(!exists(site, 'blog/images'));
  assert.equal(read(site, 'blog/first/index.html'), HTML);
  assert.equal(read(site, 'llms.txt'), '# Ex\n\n## Docs\n\n- [Intro Title](https://ex.test/docs/intro.md)\n');
});

test('blog: the other slash form never overwrites another page\'s twin or leaves the site', async () => {
  // /blog/a/index is its own post, so /blog/a's second form (/blog/a/index.md) is already taken.
  const site = makeSite({ withDocs: false });
  write(path.join(site.siteDir, 'blog', 'a.md'), '---\ntitle: A\n---\n\nPost A.\n');
  write(path.join(site.siteDir, 'blog', 'a-index.md'), '---\ntitle: A Index\n---\n\nPost A index.\n');
  const colliding = [
    { path: '/blog/a/index', plugin: { name: BLOG, id: 'default' }, metadata: { sourceFilePath: 'blog/a-index.md' } },
    { path: '/blog/a', plugin: { name: BLOG, id: 'default' }, metadata: { sourceFilePath: 'blog/a.md' } },
  ];
  // Whichever post is processed first, /blog/a/index.md stays the twin of the post that owns it.
  site.routes = colliding;
  await run(site);
  assert.equal(read(site, 'blog/a.md'), '# A\n\nPost A.\n');
  assert.equal(read(site, 'blog/a/index.md'), '# A Index\n\nPost A index.\n');
  const reversed = makeSite({ withDocs: false });
  write(path.join(reversed.siteDir, 'blog', 'a.md'), '---\ntitle: A\n---\n\nPost A.\n');
  write(path.join(reversed.siteDir, 'blog', 'a-index.md'), '---\ntitle: A Index\n---\n\nPost A index.\n');
  reversed.routes = [...colliding].reverse();
  await run(reversed);
  assert.equal(read(reversed, 'blog/a/index.md'), '# A Index\n\nPost A index.\n');

  // A post routed at the baseUrl itself has no second form inside the build directory.
  const rootPost = makeSite({ baseUrl: '/blog/', routeBasePath: '/', trailingSlash: true, withDocs: false });
  rootPost.routes = [{ path: '/blog/', plugin: { name: BLOG, id: 'default' }, metadata: { sourceFilePath: 'blog/first.md' } }];
  await run(rootPost);
  assert.deepEqual(listFiles(rootPost.outDir).filter(file => file.endsWith('.md')), ['index.md']);
  assert.ok(!fs.existsSync(path.join(rootPost.outDir, '..', 'blog.md')));
});

test('validateOptions: blog must be a boolean', () => {
  assert.throws(() => plugin.validateOptions({ options: { blog: 'yes' } }), /\[markdown-source-plugin\] .*blog must be true or false/);
  assert.equal(plugin.validateOptions({ options: { blog: false } }).blog, false);
  assert.equal(plugin.validateOptions({ options: {} }).blog, undefined);
});

test('global data: a docs-only site publishes exactly the 2.4.0 keys; the blog switch appears only with a blog plugin', async () => {
  const dataFor = async (rawOptions, allContent) => {
    const instance = plugin({ siteDir: '/tmp' }, plugin.validateOptions({ options: rawOptions }));
    const calls = { contentLoaded: undefined, allContentLoaded: 'not called' };
    await instance.contentLoaded({ actions: { setGlobalData: d => { calls.contentLoaded = d; } } });
    await instance.allContentLoaded({ allContent, actions: { setGlobalData: d => { calls.allContentLoaded = d; } } });
    return calls;
  };
  const withBlog = { [DOCS]: { default: {} }, [BLOG]: { default: { blogPosts: [] } } };
  const docsOnly = { [DOCS]: { default: {} } };

  const docs = await dataFor({}, docsOnly);
  assert.deepEqual(Object.keys(docs.contentLoaded), ['docsPath', 'aiProviders', 'aiPrompt']);
  assert.equal(docs.allContentLoaded, 'not called');

  // Docusaurus merges allContentLoaded data over contentLoaded data.
  assert.deepEqual((await dataFor({}, withBlog)).allContentLoaded, { blog: true });
  assert.equal((await dataFor({ blog: false }, withBlog)).allContentLoaded, 'not called');
  assert.equal((await dataFor({}, undefined)).allContentLoaded, 'not called');
});

test('blog: the title comes from the blog plugin\'s parsed metadata, in the twin and in llms.txt', async () => {
  const site = makeSite({ withDocs: false });
  write(path.join(site.siteDir, 'blog', 'yaml.md'), "---\ntitle: 'It''s working' # internal note\n---\n\nBody.\n");
  write(path.join(site.siteDir, 'blog', '2024-01-01-from-file-name.md'), 'No front matter, no heading.\n');
  site.routes = [
    { path: '/blog/yaml', plugin: { name: BLOG, id: 'default' }, metadata: { sourceFilePath: 'blog/yaml.md' } },
    { path: '/blog/2024/01/01/from-file-name', plugin: { name: BLOG, id: 'default' }, metadata: { sourceFilePath: 'blog/2024-01-01-from-file-name.md' } },
    { path: '/blog/first', plugin: { name: BLOG, id: 'default' }, metadata: { sourceFilePath: 'blog/first.md' } },
  ];
  site.plugins[0].content = { blogPosts: [
    { metadata: { permalink: '/blog/yaml', title: "It's working" } },
    { metadata: { permalink: '/blog/2024/01/01/from-file-name', title: 'from-file-name' } },
    // /blog/first is not listed: its title falls back to the front matter line
  ] };
  await run(site);
  assert.equal(read(site, 'blog/yaml.md'), "# It's working\n\nBody.\n");
  assert.equal(read(site, 'blog/2024/01/01/from-file-name.md'), '# from-file-name\n\nNo front matter, no heading.\n');
  assert.ok(read(site, 'blog/first.md').startsWith('# First Post\n'));
  assert.equal(
    read(site, 'llms.txt'),
    "# Ex\n\n## Blog\n\n- [It's working](https://ex.test/blog/yaml.md)\n- [from-file-name](https://ex.test/blog/2024/01/01/from-file-name.md)\n- [First Post](https://ex.test/blog/first.md)\n"
  );
});

test('blog: the second slash form never leaves the build directory', async () => {
  const site = makeSite({ baseUrl: '/site/', routeBasePath: '/', trailingSlash: false, withDocs: false });
  site.routes = [{ path: '/site/..', plugin: { name: BLOG, id: 'default' }, metadata: { sourceFilePath: 'blog/first.md' } }];
  await run(site);
  assert.ok(!fs.existsSync(path.join(site.outDir, '..', 'index.md')), 'nothing is written above the build directory');
  assert.deepEqual(fs.readdirSync(path.join(site.outDir, '..')).sort(), ['build', 'site']);
});

test('blog: the second slash form does not replace a file that is already there, and a failure keeps the twin advertised', async () => {
  const site = makeSite({ withDocs: false });
  write(path.join(site.outDir, 'blog', 'first', 'index.md'), 'a static file');
  // a directory where second's other form would go: the write cannot succeed
  fs.mkdirSync(path.join(site.outDir, 'blog', 'second', 'index.md'), { recursive: true });
  await run(site);
  assert.equal(read(site, 'blog/first/index.md'), 'a static file');
  assert.ok(read(site, 'blog/first.md').startsWith('# First Post\n'));
  assert.ok(read(site, 'blog/second.md').startsWith('# Second: Post\n'));
  assert.ok(read(site, 'blog/second/index.html').includes('href="https://ex.test/blog/second.md"'));
  assert.ok(read(site, 'llms.txt').includes('- [Second: Post](https://ex.test/blog/second.md)'));
});

test('blog: a second slash form that cannot be written is reported, not fatal: the twin stays advertised', async () => {
  const site = makeSite({ trailingSlash: false, withDocs: false });
  // a regular file where the folder for /blog/second/index.md would have to be
  write(path.join(site.outDir, 'blog', 'second'), 'a file, not a folder');
  await run(site);
  assert.ok(read(site, 'blog/second.md').startsWith('# Second: Post\n'));
  assert.equal(read(site, 'blog/second'), 'a file, not a folder');
  assert.ok(read(site, 'blog/second.html').includes('href="https://ex.test/blog/second.md"'));
  assert.ok(read(site, 'llms.txt').includes('- [Second: Post](https://ex.test/blog/second.md)'));
});

test('blog: image folders are copied without replacing build files and without markdown sources', async () => {
  const site = makeSite({ withDocs: false });
  write(path.join(site.siteDir, 'blog', 'images', 'draft.md'), '---\ndraft: true\n---\nSecret draft.\n');
  write(path.join(site.siteDir, 'blog', 'images', 'taken.png'), 'from the blog folder');
  write(path.join(site.outDir, 'blog', 'images', 'taken.png'), 'already in the build');
  await run(site);
  assert.equal(read(site, 'blog/images/shot.png'), 'png');
  assert.equal(read(site, 'blog/images/taken.png'), 'already in the build');
  assert.ok(!exists(site, 'blog/images/draft.md'));
});

test('blog: a regular file named images is not an image folder and does not stop the build', async () => {
  const site = makeSite({ withDocs: false });
  fs.rmSync(path.join(site.siteDir, 'blog', 'images'), { recursive: true });
  write(path.join(site.siteDir, 'blog', 'images'), 'a file');
  await run(site);
  assert.ok(read(site, 'blog/first.md').startsWith('# First Post\n'));
  assert.ok(!exists(site, 'blog/images'));
  assert.equal(read(site, 'blog/img/logo.png'), 'png');
});

test('blog: a linked image folder is copied as real files, still without markdown sources', async () => {
  const site = makeSite({ withDocs: false });
  const shared = path.join(site.siteDir, '..', 'shared-assets');
  write(path.join(shared, 'photo.png'), 'photo');
  write(path.join(shared, 'draft.md'), 'Secret draft.\n');
  fs.rmSync(path.join(site.siteDir, 'blog', 'images'), { recursive: true });
  fs.symlinkSync(shared, path.join(site.siteDir, 'blog', 'images'), 'dir');
  await run(site);
  assert.equal(read(site, 'blog/images/photo.png'), 'photo');
  assert.ok(!exists(site, 'blog/images/draft.md'));
  assert.ok(!fs.lstatSync(path.join(site.outDir, 'blog', 'images')).isSymbolicLink());
});

test('blog: second slash forms are written after every page\'s own twin, so they cannot block one', async () => {
  // The post's second form wants the folder docs/intro.md/, the doc processed after it wants the file docs/intro.md.
  const site = makeSite({ trailingSlash: false });
  site.routes = [
    { path: '/docs/intro.md', plugin: { name: BLOG, id: 'default' }, metadata: { sourceFilePath: 'blog/first.md' } },
    { path: '/docs/intro', plugin: { name: DOCS, id: 'default' }, metadata: { sourceFilePath: 'docs/intro.md' } },
  ];
  await run(site);
  assert.ok(read(site, 'docs/intro.md').includes('Stays as written.'), 'the doc keeps its twin');
  assert.ok(read(site, 'docs/intro.md.md').startsWith('# First Post\n'), 'the post keeps its own twin');
  assert.ok(read(site, 'llms.txt').includes('- [Intro Title](https://ex.test/docs/intro.md)'));
});

test('blog: when two posts would claim the same second form, neither gets it', async () => {
  for (const order of ['forward', 'reverse']) {
    const site = makeSite({ withDocs: false });
    write(path.join(site.siteDir, 'blog', 'a.md'), '---\ntitle: A\n---\n\nPost A.\n');
    write(path.join(site.siteDir, 'blog', 'a-index.md'), '---\ntitle: A Index\n---\n\nPost A index.\n');
    // /blog/a -> /blog/a/index.md and /blog/a/index/ -> /blog/a/index.md
    site.routes = [
      { path: '/blog/a', plugin: { name: BLOG, id: 'default' }, metadata: { sourceFilePath: 'blog/a.md' } },
      { path: '/blog/a/index/', plugin: { name: BLOG, id: 'default' }, metadata: { sourceFilePath: 'blog/a-index.md' } },
    ];
    if (order === 'reverse') site.routes.reverse();
    await run(site);
    assert.equal(read(site, 'blog/a.md'), '# A\n\nPost A.\n');
    assert.equal(read(site, 'blog/a/index/index.md'), '# A Index\n\nPost A index.\n');
    assert.ok(!exists(site, 'blog/a/index.md'), `ambiguous second form left out (${order})`);
  }
});

test('blog: the parsed title is found by source file when the route gained or lost a trailing slash', async () => {
  const site = makeSite({ trailingSlash: true, withDocs: false });
  write(path.join(site.siteDir, 'blog', 'yaml.md'), "---\ntitle: 'It''s ready' # private note\n---\n\nBody.\n");
  site.routes = [{ path: '/blog/yaml/', plugin: { name: BLOG, id: 'default' }, metadata: { sourceFilePath: 'blog/yaml.md' } }];
  // Docusaurus keeps the permalink as written; only the route gets the slash.
  site.plugins[0].content = { blogPosts: [{ metadata: { source: '@site/blog/yaml.md', permalink: '/blog/yaml', title: "It's ready" } }] };
  await run(site);
  assert.equal(read(site, 'blog/yaml/index.md'), "# It's ready\n\nBody.\n");
  assert.ok(read(site, 'llms.txt').includes("- [It's ready](https://ex.test/blog/yaml/index.md)"));
});

test('docs: the img folder copy replaces a file already in the build, as it did in 2.4.0', async () => {
  const site = makeSite({});
  write(path.join(site.outDir, 'docs', 'img', 'pic.png'), 'older file');
  await run(site);
  assert.equal(read(site, 'docs/img/pic.png'), 'png');
});

test('blog: an image folder copy never writes through a link that an earlier copy put in the build', async () => {
  // A standalone page under /blog/ whose img folder is a link to a shared folder:
  // the page's copy (unchanged from 2.4.0) puts build/blog/img there as a link.
  // The blog's own img folder has the same destination and must not follow it.
  const site = makeSite({ trailingSlash: true, withDocs: false });
  const shared = path.join(site.siteDir, '..', 'shared');
  write(path.join(shared, 'kept.png'), 'shared file');
  write(path.join(site.siteDir, 'src', 'pages', 'blog', 'about.md'), '# About\n');
  fs.symlinkSync(shared, path.join(site.siteDir, 'src', 'pages', 'blog', 'img'), 'dir');
  site.routes.unshift({
    path: '/blog/about',
    plugin: { name: 'docusaurus-plugin-content-pages', id: 'default' },
    metadata: { sourceFilePath: 'src/pages/blog/about.md' },
  });
  await run(site);
  assert.deepEqual(fs.readdirSync(shared), ['kept.png'], 'nothing is written into the linked folder');
  assert.equal(read(site, 'blog/images/shot.png'), 'png', 'the other image folder is still copied');
});

test('blog: the same holds for a linked folder one level down inside the image folder', async () => {
  const site = makeSite({ trailingSlash: true, withDocs: false });
  const shared = path.join(site.siteDir, '..', 'shared');
  write(path.join(shared, 'kept.png'), 'shared file');
  // the page's img folder is copied to build/blog/img/img, as a link
  write(path.join(site.siteDir, 'src', 'pages', 'blog', 'img', 'about.md'), '# About\n');
  fs.symlinkSync(shared, path.join(site.siteDir, 'src', 'pages', 'blog', 'img', 'img'), 'dir');
  write(path.join(site.siteDir, 'blog', 'img', 'img', 'nested.png'), 'png');
  site.routes.unshift({
    path: '/blog/img/about',
    plugin: { name: 'docusaurus-plugin-content-pages', id: 'default' },
    metadata: { sourceFilePath: 'src/pages/blog/img/about.md' },
  });
  await run(site);
  assert.deepEqual(fs.readdirSync(shared), ['kept.png']);
  assert.equal(read(site, 'blog/img/logo.png'), 'png', 'the rest of the folder is copied');
});

test('blog: a link inside an image folder that points at a markdown file is left out like the file itself', async () => {
  const site = makeSite({ withDocs: false });
  write(path.join(site.siteDir, 'blog', 'draft.md'), '---\ndraft: true\n---\nSecret draft.\n');
  fs.symlinkSync(path.join('..', 'draft.md'), path.join(site.siteDir, 'blog', 'images', 'notes.txt'), 'file');
  // and a file is judged by its own name too, whatever it links to
  fs.symlinkSync('shot.png', path.join(site.siteDir, 'blog', 'images', 'alias.md'), 'file');
  await run(site);
  assert.ok(!exists(site, 'blog/images/notes.txt'));
  assert.ok(!exists(site, 'blog/images/alias.md'));
  assert.equal(read(site, 'blog/images/shot.png'), 'png');
});
