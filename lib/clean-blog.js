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
// preview ends. It is removed when it stands alone on its line, which is how
// Docusaurus reads it; a marker quoted inside a sentence is text and stays.
function removeTruncateMarkers(segment) {
  return segment
    .replace(/(^|\x00FENCE\d+\x00)[ \t]*<!--\s*truncate\s*-->[ \t]*$/gm, '$1')
    .replace(/(^|\x00FENCE\d+\x00)[ \t]*\{\/\*\s*truncate\s*\*\/\}[ \t]*$/gm, '$1');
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
    // A space would end the markdown link destination
    const imagePath = src[2].replace(/^@site\/static\//, baseUrl).replace(/ /g, '%20');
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
// Inside one, <br /> is a paragraph break and the indentation the lines share
// goes (JSX indentation would otherwise read as an indented code block); what
// is indented further, such as a nested list, keeps its relative indentation.
const centeredBlockRe = /<(div|p)\s+align\s*=\s*(["'])center\2[^>]*>([\s\S]*?)<\/\1>/g;

function dedent(text) {
  const lines = text.split('\n');
  const indents = lines.filter(line => line.trim() !== '').map(line => /^[ \t]*/.exec(line)[0].length);
  const common = indents.length ? Math.min(...indents) : 0;
  return lines.map(line => (line.trim() === '' ? '' : line.slice(common))).join('\n');
}

function unwrapCenteredBlocks(segment) {
  return segment.replace(centeredBlockRe, (fullMatch, tag, quote, inner) =>
    dedent(inner.replace(/<br\s*\/?>/g, '\n\n'))
      .replace(/\n{3,}/g, '\n\n')
      .replace(/^\n+/, '')
      .trimEnd()
  );
}

// Image alt text may hold escaped characters and one level of square
// brackets: ![Press \[ to begin](a.png), ![Step [1]](a.png)
const IMAGE_ALT = '(?:\\\\.|[^\\[\\]\\\\]|\\[[^\\[\\]]*\\])*';
const emphasisedImageRe = new RegExp(`<em>\\s*(!\\[${IMAGE_ALT}\\]\\([^)]+\\))\\s*<\\/em>`, 'g');
const relativeImageRe = new RegExp(`!\\[(${IMAGE_ALT})\\]\\((?:\\.\\/)?(images|img)\\/([^)]+)\\)`, 'g');

// <em>![alt](src)</em> → the image; a caption line that is only <em>text</em> → *text*
function convertEmphasisTags(segment) {
  return segment
    .replace(emphasisedImageRe, '$1')
    .replace(/^([ \t]*)<em>([^<\n]+)<\/em>[ \t]*$/gm, '$1*$2*');
}

// :::note Title / :::note[Title] … ::: → a bold label and a blockquote.
// As in the directive syntax Docusaurus uses, a block closes at the first line
// that is only colons and at least as long as its opening run; an admonition
// that contains others therefore opens with more colons than they do.
// The rest of the opening line is read in code, not by the regex, so a long
// run of spaces cannot make it backtrack.
const admonitionOpenRe = /^([ \t]*)(:{3,})([A-Za-z][\w-]*)(.*)$/;

// '' → no title, ' Title' → 'Title', '[Title]' → 'Title'. Anything else glued
// to the type (attributes such as {.class}) is not a form this rule converts.
function admonitionTitle(rest) {
  const text = rest.trim();
  if (text === '') return '';
  if (text.startsWith('[') && text.endsWith(']')) return text.slice(1, -1).trim();
  return /^[ \t]/.test(rest) ? text : null;
}

function findAdmonitionClose(lines, from, colons) {
  for (let i = from; i < lines.length; i++) {
    const text = lines[i].text.trim();
    if (text.length >= colons.length && /^:+$/.test(text)) return i;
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
    const title = open ? admonitionTitle(open[4]) : null;
    const close = title !== null ? findAdmonitionClose(lines, i + 1, open[2]) : -1;
    if (close === -1) {
      out.push(lines[i]);
      continue;
    }

    const [, indent, , type] = open;
    const label = type[0].toUpperCase() + type.slice(1);

    let body = convertAdmonitionLines(
      lines.slice(i + 1, close).map(line => ({
        text: line.text.startsWith(indent) ? line.text.slice(indent.length) : line.text.trimStart(),
        sep: line.sep,
      }))
    );
    while (body.length && isBlank(body[0])) body.shift();
    while (body.length && isBlank(body[body.length - 1])) body.pop();

    // A paragraph right above would swallow the label, and one right below
    // would be read as more of the quote, so both sides get a blank line.
    if (out.length && !isBlank(out[out.length - 1])) out.push({ text: '', sep: '\n' });
    out.push({ text: `${indent}**${title ? `${label}: ${title}` : label}**`, sep: '\n' });
    for (const line of body) {
      out.push({ text: isBlank(line) ? `${indent}>` : `${indent}> ${line.text}`, sep: line.sep });
    }
    // Whatever followed the closing ":::" line now follows the block. A code
    // block that ends the body brings its own line break back with it.
    const last = out[out.length - 1];
    last.sep = fenceTokenEndRe.test(last.text) ? '' : lines[close].sep;
    const next = lines[close + 1];
    if (next && !isBlank(next) && lines[close].sep !== '') out.push({ text: '', sep: '\n' });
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
    relativeImageRe,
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
