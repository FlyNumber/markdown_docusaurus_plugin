const fenceOpenerRe = /^ {0,3}(`{3,}|~{3,})/;

// `quoteAware` (blog posts only): when the transform has put a block behind a
// blockquote prefix, repeat that prefix on every line of the restored block.
// Off by default so every other caller restores blocks exactly as before.
function transformOutsideCodeFences(content, transform, { quoteAware = false } = {}) {
  const lines = content.split('\n');
  const fences = [];
  let buffer = '';
  let fenceContent = '';
  let inFence = false;
  let fenceMarker = '';
  let fenceLen = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const sep = i < lines.length - 1 ? '\n' : '';

    if (!inFence) {
      const m = line.match(fenceOpenerRe);
      if (m) {
        inFence = true;
        fenceMarker = m[1][0];
        fenceLen = m[1].length;
        fenceContent = line + sep;
      } else {
        buffer += line + sep;
      }
    } else {
      fenceContent += line + sep;
      const closerRe = new RegExp('^ {0,3}' + fenceMarker + '{' + fenceLen + ',}\\s*$');
      if (closerRe.test(line)) {
        const idx = fences.length;
        fences.push(fenceContent);
        buffer += '\x00FENCE' + idx + '\x00';
        inFence = false;
        fenceContent = '';
      }
    }
  }

  if (inFence) {
    const idx = fences.length;
    fences.push(fenceContent);
    buffer += '\x00FENCE' + idx + '\x00';
  }

  let transformed = transform(buffer);
  for (let i = 0; i < fences.length; i++) {
    const token = '\x00FENCE' + i + '\x00';
    const at = transformed.indexOf(token);
    if (at === -1) continue;
    // A transform may have moved the block into a blockquote (an admonition
    // turned into "> " lines); the quote prefix then has to lead every line of it.
    const prefix = quoteAware ? transformed.slice(transformed.lastIndexOf('\n', at - 1) + 1, at) : '';
    const fence = quotePrefixRe.test(prefix) ? quoteFence(fences[i], prefix) : fences[i];
    transformed = transformed.slice(0, at) + fence + transformed.slice(at + token.length);
  }
  return transformed;
}

// One or more ">" markers, with any indentation before, between and after them
const quotePrefixRe = /^(?:[ \t]*>)+[ \t]*$/;

function quoteFence(fence, prefix) {
  const lines = fence.split('\n');
  return lines
    .map((line, i) => {
      if (i === 0) return line; // the prefix is already in front of the placeholder
      if (i === lines.length - 1 && line === '') return line; // trailing newline
      return line === '' ? prefix.trimEnd() : prefix + line;
    })
    .join('\n');
}

module.exports = { transformOutsideCodeFences };
