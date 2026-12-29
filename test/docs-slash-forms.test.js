const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const plugin = require('../index');

const HTML = '<!doctype html><html><head><title>t</title></head><body></body></html>';

function makeDocsSite({ trailingSlash }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mdsp-docs-slash-'));
  const siteDir = path.join(root, 'site');
  const outDir = path.join(root, 'build');
  fs.mkdirSync(path.join(siteDir, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(siteDir, 'docs', 'foo.md'), '# Foo\n\nDocs body.\n');
  const slash = trailingSlash === true ? '/' : '';
  const htmlDir = path.join(outDir, 'docs', 'foo');
  fs.mkdirSync(htmlDir, { recursive: true });
  fs.writeFileSync(path.join(htmlDir, 'index.html'), HTML);
  if (trailingSlash === false) {
    fs.writeFileSync(path.join(outDir, 'docs', 'foo.html'), HTML);
  }
  return {
    siteDir,
    outDir,
    routes: [{ path: '/docs/foo' + slash, metadata: { sourceFilePath: 'docs/foo.md' } }],
    siteConfig: { url: 'https://ex.test', title: 'Ex', tagline: '', baseUrl: '/', trailingSlash },
  };
}

async function run(site) {
  const options = plugin.validateOptions({ options: {} });
  const instance = plugin({ siteDir: site.siteDir, siteConfig: site.siteConfig }, options);
  const log = console.log; const err = console.error;
  console.log = () => {}; console.error = () => {};
  try {
    await instance.postBuild({
      outDir: site.outDir,
      routes: site.routes,
      baseUrl: '/',
      siteConfig: site.siteConfig,
    });
  } finally {
    console.log = log; console.error = err;
  }
}

const read = (site, rel) => fs.readFileSync(path.join(site.outDir, rel), 'utf8');

test('docs: trailingSlash true also writes the twin for the no-slash form (#13)', async () => {
  const site = makeDocsSite({ trailingSlash: true });
  await run(site);
  assert.equal(read(site, 'docs/foo/index.md'), '# Foo\n\nDocs body.\n');
  assert.equal(read(site, 'docs/foo.md'), read(site, 'docs/foo/index.md'));
  assert.ok(read(site, 'docs/foo/index.html').includes('href="https://ex.test/docs/foo/index.md"'));
  assert.equal(read(site, 'llms.txt'), '# Ex\n\n## Docs\n\n- [Foo](https://ex.test/docs/foo/index.md)\n');
});

test('docs: trailingSlash false also writes the twin for the trailing-slash form (#13)', async () => {
  const site = makeDocsSite({ trailingSlash: false });
  await run(site);
  assert.equal(read(site, 'docs/foo.md'), '# Foo\n\nDocs body.\n');
  assert.equal(read(site, 'docs/foo/index.md'), read(site, 'docs/foo.md'));
  assert.ok(read(site, 'docs/foo.html').includes('href="https://ex.test/docs/foo.md"'));
  assert.equal(read(site, 'llms.txt'), '# Ex\n\n## Docs\n\n- [Foo](https://ex.test/docs/foo.md)\n');
});
