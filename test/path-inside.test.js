const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { isInside, resolvesInside } = require('../lib/path-inside');

function makeTree() {
  // realpath: the system temp folder is itself a link on some platforms
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mdsp-inside-')));
  const build = path.join(root, 'build');
  const outside = path.join(root, 'outside');
  fs.mkdirSync(path.join(build, 'blog'), { recursive: true });
  fs.mkdirSync(outside);
  return { root, build, outside };
}

test('isInside: by path alone', () => {
  const dir = path.join(path.sep, 'out', 'build');
  assert.equal(isInside(dir, path.join(dir, 'a', 'b.md')), true);
  assert.equal(isInside(dir, path.join(dir, '..', 'b.md')), false);
});

test('resolvesInside: a path that exists, and one that does not exist yet, below the root', async () => {
  const { build } = makeTree();
  assert.equal(await resolvesInside(build, path.join(build, 'blog')), true);
  assert.equal(await resolvesInside(build, path.join(build, 'blog', 'img', 'deep', 'a.png')), true);
  assert.equal(await resolvesInside(build, build), true);
});

test('resolvesInside: a folder in the root that is a link to somewhere else is outside, and so is everything below it', async () => {
  const { build, outside } = makeTree();
  fs.symlinkSync(outside, path.join(build, 'blog', 'img'), 'dir');
  assert.equal(await resolvesInside(build, path.join(build, 'blog', 'img')), false);
  assert.equal(await resolvesInside(build, path.join(build, 'blog', 'img', 'a.png')), false);
  assert.equal(await resolvesInside(build, path.join(build, 'blog', 'img', 'new', 'a.png')), false);
  // a sibling that is a real folder is unaffected
  assert.equal(await resolvesInside(build, path.join(build, 'blog', 'images', 'a.png')), true);
});

test('resolvesInside: a link that stays inside the root is fine; a dangling link is not', async () => {
  const { build } = makeTree();
  fs.mkdirSync(path.join(build, 'real'));
  fs.symlinkSync(path.join(build, 'real'), path.join(build, 'alias'), 'dir');
  assert.equal(await resolvesInside(build, path.join(build, 'alias', 'a.png')), true);
  fs.symlinkSync(path.join(build, 'nowhere'), path.join(build, 'dangling'), 'dir');
  assert.equal(await resolvesInside(build, path.join(build, 'dangling', 'a.png')), false);
});

test('resolvesInside: the root itself may be reached through a link', async () => {
  const { root, build } = makeTree();
  const viaLink = path.join(root, 'build-link');
  fs.symlinkSync(build, viaLink, 'dir');
  assert.equal(await resolvesInside(viaLink, path.join(viaLink, 'blog', 'a.png')), true);
  assert.equal(await resolvesInside(path.join(root, 'missing'), path.join(root, 'missing', 'a.png')), false);
});
