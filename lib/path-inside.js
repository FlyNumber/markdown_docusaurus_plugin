// Containment checks for the files this plugin adds on top of a route's own twin.
const fs = require('fs-extra');
const path = require('path');

// By path alone: `target` is `dir` itself or below it.
function isInside(dir, target) {
  const rel = path.relative(dir, target);
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
}

// Where a path really is once links are followed, for a path that may not exist
// yet: the real path of its nearest existing ancestor plus the rest. Null when
// something on the way exists but cannot be resolved (a dangling link).
async function realDestination(target) {
  const rest = [];
  let current = path.resolve(target);
  for (;;) {
    const exists = await fs.lstat(current).then(() => true, () => false);
    if (exists) {
      const real = await fs.realpath(current).catch(() => null);
      return real === null ? null : path.join(real, ...rest);
    }
    const parent = path.dirname(current);
    if (parent === current) return null;
    rest.unshift(path.basename(current));
    current = parent;
  }
}

// With links followed: writing to `target` lands inside `rootDir`. A folder in
// the build can be a link (an image folder that is one in the source is copied
// as one), and a write below it would end up wherever the link points.
async function resolvesInside(rootDir, target) {
  const [root, real] = await Promise.all([fs.realpath(rootDir).catch(() => null), realDestination(target)]);
  return root !== null && real !== null && isInside(root, real);
}

module.exports = { isInside, resolvesInside };
