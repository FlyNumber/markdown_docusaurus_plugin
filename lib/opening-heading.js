// Does a markdown text open with a level-one heading?
//
// Used for blog posts: the post's title is put on top of its twin as "# Title"
// unless the post already opens with its own H1. The answer follows the
// CommonMark block rules for the first block of the text, line by line, and is
// checked against a real CommonMark parser over generated openings in
// test/opening-heading.test.js. Change a rule here only together with that test.
//
// The first block is an H1 when it is
//   - an ATX heading with one "#", or
//   - a Setext heading: a paragraph closed by an "=" underline before anything
//     else ends that paragraph.

const INDENTED_CODE = /^(?: {4}| {0,3}\t)/;
const ATX_HEADING = /^ {0,3}(#{1,6})(?:[ \t]|$)/;
const H1_UNDERLINE = /^ {0,3}=+[ \t]*$/;
const H2_UNDERLINE = /^ {0,3}-+[ \t]*$/;
// A backtick fence cannot have a backtick in its info string
const FENCE_OPEN = /^ {0,3}(?:`{3,}[^`]*$|~{3,})/;
const BLOCK_QUOTE = /^ {0,3}>/;
const THEMATIC_BREAK = /^ {0,3}([-*_])[ \t]*(?:\1[ \t]*){2,}$/;
// Any list item opens a list at the start of a text; only a bullet with content
// or an ordered item numbered 1 can cut into a paragraph.
const LIST_ITEM = /^ {0,3}(?:[-+*]|\d{1,9}[.)])(?:[ \t]|$)/;
const LIST_ITEM_IN_PARAGRAPH = /^ {0,3}(?:[-+*]|1[.)])[ \t]+\S/;

// HTML blocks, by the start conditions of the CommonMark spec. Kinds 1 to 6
// can cut into a paragraph, kind 7 (any other complete tag alone on its line)
// only starts a block of its own.
const HTML_BLOCK_NAMES =
  'address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|' +
  'fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|' +
  'menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|' +
  'track|ul';
const HTML_BLOCK_1_TO_6 = new RegExp(
  '^ {0,3}<(?:' +
    '(?:script|pre|style|textarea)(?:[ \\t>]|$)' + // 1
    '|!--' + // 2
    '|\\?' + // 3
    '|![A-Za-z]' + // 4
    '|!\\[CDATA\\[' + // 5
    `|/?(?:${HTML_BLOCK_NAMES})(?:[ \\t]|/?>|$)` + // 6
  ')',
  'i'
);
const HTML_ATTRIBUTE = '[ \\t]+[A-Za-z_:][A-Za-z0-9_.:-]*(?:[ \\t]*=[ \\t]*(?:[^ \\t"\'=<>`]+|\'[^\']*\'|"[^"]*"))?';
const HTML_BLOCK_7 = new RegExp(
  `^ {0,3}(?:<[A-Za-z][A-Za-z0-9-]*(?:${HTML_ATTRIBUTE})*[ \\t]*/?>|</[A-Za-z][A-Za-z0-9-]*[ \\t]*>)[ \\t]*$`
);

const isBlank = (line) => /^[ \t]*$/.test(line);

// A line that is something other than the first line of a paragraph
function opensAnotherBlock(line) {
  return (
    INDENTED_CODE.test(line) ||
    FENCE_OPEN.test(line) ||
    BLOCK_QUOTE.test(line) ||
    THEMATIC_BREAK.test(line) ||
    LIST_ITEM.test(line) ||
    HTML_BLOCK_1_TO_6.test(line) ||
    HTML_BLOCK_7.test(line)
  );
}

// A line that ends the paragraph above it instead of continuing it. (An
// indented line continues it: indented code cannot cut into a paragraph.)
function endsParagraph(line) {
  return (
    ATX_HEADING.test(line) ||
    H2_UNDERLINE.test(line) || // makes the paragraph a level-two heading
    FENCE_OPEN.test(line) ||
    BLOCK_QUOTE.test(line) ||
    THEMATIC_BREAK.test(line) ||
    LIST_ITEM_IN_PARAGRAPH.test(line) ||
    HTML_BLOCK_1_TO_6.test(line)
  );
}

function startsWithH1(content) {
  const lines = content.split('\n');
  let first = 0;
  while (first < lines.length && isBlank(lines[first])) first++;
  if (first === lines.length) return false;

  const atx = ATX_HEADING.exec(lines[first]);
  if (atx) return atx[1].length === 1;
  if (opensAnotherBlock(lines[first])) return false;

  // The first block is a paragraph: is it closed by an "=" underline?
  for (let i = first + 1; i < lines.length; i++) {
    if (isBlank(lines[i])) return false;
    if (H1_UNDERLINE.test(lines[i])) return true;
    if (endsParagraph(lines[i])) return false;
  }
  return false;
}

module.exports = { startsWithH1 };
