// Cleaning rules that only run for blog posts (routes owned by
// docusaurus-plugin-content-blog). Docs keep the rules in clean-markdown.js
// unchanged; every function here is called from its blog branch, on text that
// already has fenced code blocks swapped for placeholders.

// A fence placeholder swallows the newline that ended the fence, so the line
// after a code block is glued to it. Split there too, and remember each line's
// real separator so the text can be put back together exactly.
const lineSplitRe = /(\n|(?<=\x00FENCE\d+\x00))/;
const fenceTokenEndRe = /\x00FENCE\d+\x00$/;

function splitLines(segment) {
  const parts = segment.split(lineSplitRe);
  const lines = [];
  for (let i = 0; i < parts.length; i += 2) {
    lines.push({ text: parts[i], sep: parts[i + 1] ?? '' });
  }
  return lines;
}

function joinLines(lines) {
  return lines.map(line => line.text + line.sep).join('');
}

// <!-- truncate --> (and the MDX comment form) only marks where the blog list
// preview ends.
function removeTruncateMarkers(segment) {
  return segment
    .replace(/<!--\s*truncate\s*-->/g, '')
    .replace(/\{\/\*\s*truncate\s*\*\/\}/g, '');
}

// <img src={require('./images/a.png').default} alt="…" width="…" /> → ![…](./images/a.png)
// Attributes may come in any order; an <img> with a plain src is left alone.
const jsxImgRe = /<img\b((?:[^>"'{]|"[^"]*"|'[^']*'|\{[^}]*\})*?)\/?>/g;
const requireSrcRe = /\bsrc\s*=\s*\{\s*require\(\s*(["'])([^"']+)\1\s*\)\.default\s*\}/;
const altAttrRe = /\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/;

function convertJsxImages(segment, baseUrl = '/') {
  return segment.replace(jsxImgRe, (fullMatch, attrs) => {
    const src = requireSrcRe.exec(attrs);
    if (!src) return fullMatch;
    const alt = altAttrRe.exec(attrs);
    const imagePath = src[2].replace(/^@site\/static\//, baseUrl);
    return `![${alt ? (alt[1] ?? alt[2]) : ''}](${imagePath})`;
  });
}

// <TwitterTweetEmbed tweetId="…" /> (react-twitter-embed) → a link to the tweet
const tweetEmbedRe = /<TwitterTweetEmbed\b[^>]*?\btweetId\s*=\s*(?:"([^"]+)"|'([^']+)'|\{\s*["']([^"']+)["']\s*\})[^>]*?(?:\/>|>\s*<\/TwitterTweetEmbed>)/g;

function convertTweetEmbeds(segment) {
  return segment.replace(
    tweetEmbedRe,
    (fullMatch, a, b, c) => `[Twitter Post](https://twitter.com/i/status/${a ?? b ?? c})`
  );
}

// <div align="center" …>…</div> and <p align="center">…</p> only centre their
// content, which markdown cannot express: keep the content, drop the wrapper.
// Inside one, <br /> is a paragraph break and the JSX indentation goes (it
// would otherwise read as an indented code block).
const centeredBlockRe = /<(div|p)\s+align\s*=\s*(["'])center\2[^>]*>([\s\S]*?)<\/\1>/g;

function unwrapCenteredBlocks(segment) {
  return segment.replace(centeredBlockRe, (fullMatch, tag, quote, inner) =>
    inner
      .replace(/<br\s*\/?>/g, '\n\n')
      .split('\n')
      .map(line => line.trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
}

// <em>![alt](src)</em> → the image; a caption line that is only <em>text</em> → *text*
function convertEmphasisTags(segment) {
  return segment
    .replace(/<em>\s*(!\[[^\]]*\]\([^)]+\))\s*<\/em>/g, '$1')
    .replace(/^([ \t]*)<em>([^<\n]+)<\/em>[ \t]*$/gm, '$1*$2*');
}

// :::note Title / :::note[Title] … ::: → a bold label and a blockquote.
// Outer admonitions use more colons than the ones they contain, so a block
// closes at the first line holding exactly its own run of colons.
const admonitionOpenRe = /^([ \t]*)(:{3,})([A-Za-z][\w-]*)(?:\[([^\]]*)\]|[ \t]+(.*?))?[ \t]*$/;

function findAdmonitionClose(lines, from, colons) {
  for (let i = from; i < lines.length; i++) {
    if (lines[i].text.trim() === colons) return i;
  }
  return -1;
}

function isBlank(line) {
  return line.text.trim() === '';
}

function convertAdmonitionLines(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const open = admonitionOpenRe.exec(lines[i].text);
    const close = open ? findAdmonitionClose(lines, i + 1, open[2]) : -1;
    if (close === -1) {
      out.push(lines[i]);
      continue;
    }

    const [, indent, , type, bracketTitle, spaceTitle] = open;
    const title = (bracketTitle ?? spaceTitle ?? '').trim();
    const label = type[0].toUpperCase() + type.slice(1);

    let body = convertAdmonitionLines(
      lines.slice(i + 1, close).map(line => ({
        text: line.text.startsWith(indent) ? line.text.slice(indent.length) : line.text.trimStart(),
        sep: line.sep,
      }))
    );
    while (body.length && isBlank(body[0])) body.shift();
    while (body.length && isBlank(body[body.length - 1])) body.pop();

    out.push({ text: `${indent}**${title ? `${label}: ${title}` : label}**`, sep: '\n' });
    for (const line of body) {
      out.push({ text: isBlank(line) ? `${indent}>` : `${indent}> ${line.text}`, sep: line.sep });
    }
    // Whatever followed the closing ":::" line now follows the block. A code
    // block that ends the body brings its own line break back with it.
    const last = out[out.length - 1];
    last.sep = fenceTokenEndRe.test(last.text) ? '' : lines[close].sep;
    i = close;
  }
  return out;
}

function convertAdmonitions(segment) {
  return joinLines(convertAdmonitionLines(splitLines(segment)));
}

// ![alt](./images/a.png), ![alt](images/a.png) and the img/ forms → an absolute
// URL under the directory the plugin copies that folder to (assetBase ends in /).
function rewriteBlogImagePaths(segment, assetBase) {
  return segment.replace(
    /!\[([^\]]*)\]\((?:\.\/)?(images|img)\/([^)]+)\)/g,
    (match, alt, dir, rest) => `![${alt}](${assetBase}${dir}/${rest})`
  );
}

function collapseBlankLines(segment) {
  return segment.replace(/\n{3,}/g, '\n\n');
}

module.exports = {
  removeTruncateMarkers,
  convertJsxImages,
  convertTweetEmbeds,
  unwrapCenteredBlocks,
  convertEmphasisTags,
  convertAdmonitions,
  rewriteBlogImagePaths,
  collapseBlankLines,
};
