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
// Any list item opens a list at the start of a text; only a bullet with content
// or an ordered item numbered 1 can cut into a paragraph.
const LIST_ITEM = /^ {0,3}(?:[-+*]|\d{1,9}[.)])(?:[ \t]|$)/;
const LIST_ITEM_IN_PARAGRAPH = /^ {0,3}(?:[-+*]|1[.)])[ \t]+[^ \t]/;

// HTML blocks, by the start conditions of the CommonMark spec. Kinds 1 to 6
// can cut into a paragraph, kind 7 (any other complete tag alone on its line)
// only starts a block of its own.
const HTML_BLOCK_NAMES =
  'address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|' +
  'fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|' +
  'menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|' +
  'track|ul';
// Kinds 1 and 6: a tag name, in any letter case
const HTML_BLOCK_BY_NAME = new RegExp(
  `^ {0,3}<(?:(?:script|pre|style|textarea)(?:[ \\t>]|$)|/?(?:${HTML_BLOCK_NAMES})(?:[ \\t]|/?>|$))`,
  'i'
);
// Kinds 2 to 5: comment, processing instruction, declaration, CDATA (as written)
const HTML_BLOCK_BY_MARKUP = /^ {0,3}<(?:!--|\?|![A-Za-z]|!\[CDATA\[)/;

const isHtmlBlock1To6 = (line) => HTML_BLOCK_BY_NAME.test(line) || HTML_BLOCK_BY_MARKUP.test(line);

// Kind 7: one complete opening or closing tag and nothing after it. This walks
// the line the way the parser's tokenizer does (micromark, html-flow: the
// "complete" states), which is not quite the grammar of the spec: an unquoted
// attribute value ends at "/" and may be followed by another "=".
function isCompleteTagLine(line) {
  const text = line.replace(/^ {0,3}/, '');
  if (text[0] !== '<') return false;
  let i = 1;
  const closing = text[i] === '/';
  if (closing) i++;
  if (!/[A-Za-z]/.test(text[i] ?? '')) return false;
  while (/[A-Za-z0-9-]/.test(text[i] ?? '')) i++;
  if (i < text.length && !/[ \t/>]/.test(text[i])) return false;

  const SPACE = /[ \t]/;
  let state = closing ? 'closingTagAfter' : 'attributeNameBefore';
  let quote = '';
  for (;;) {
    const char = i < text.length ? text[i] : null; // null: the end of the line
    const space = char !== null && SPACE.test(char);
    switch (state) {
      case 'closingTagAfter':
        if (space) i++;
        else state = 'end';
        break;
      case 'attributeNameBefore':
        if (char === '/') { i++; state = 'end'; }
        else if (char !== null && /[:_A-Za-z]/.test(char)) { i++; state = 'attributeName'; }
        else if (space) i++;
        else state = 'end';
        break;
      case 'attributeName':
        if (char !== null && /[-.:_A-Za-z0-9]/.test(char)) i++;
        else state = 'attributeNameAfter';
        break;
      case 'attributeNameAfter':
        if (char === '=') { i++; state = 'attributeValueBefore'; }
        else if (space) i++;
        else state = 'attributeNameBefore';
        break;
      case 'attributeValueBefore':
        if (char === null || char === '<' || char === '=' || char === '>' || char === '`') return false;
        if (char === '"' || char === "'") { quote = char; i++; state = 'attributeValueQuoted'; }
        else if (space) i++;
        else state = 'attributeValueUnquoted';
        break;
      case 'attributeValueQuoted':
        if (char === null) return false;
        if (char === quote) state = 'attributeValueQuotedAfter';
        i++;
        break;
      case 'attributeValueUnquoted':
        if (char === null || space || '"\'/<=>`'.includes(char)) state = 'attributeNameAfter';
        else i++;
        break;
      case 'attributeValueQuotedAfter':
        if (char === '/' || char === '>' || space) state = 'attributeNameBefore';
        else return false;
        break;
      case 'end':
        if (char !== '>') return false;
        i++;
        state = 'after';
        break;
      default: // 'after': only spaces and tabs may follow the tag
        if (char === null) return true;
        if (!space) return false;
        i++;
    }
  }
}

// Three or more of one marker (-, * or _) with only spaces and tabs between and
// after them. Read in one pass and not with a regex: the pattern needs a
// repeated group, and on a line of about two million markers that runs the
// regex engine out of stack (a RangeError).
function isThematicBreak(line) {
  let i = 0;
  while (i < 3 && line[i] === ' ') i++;
  const marker = line[i];
  if (marker !== '-' && marker !== '*' && marker !== '_') return false;
  let markers = 0;
  for (; i < line.length; i++) {
    if (line[i] === marker) markers++;
    else if (line[i] !== ' ' && line[i] !== '\t') return false;
  }
  return markers >= 3;
}

const isBlank = (line) => /^[ \t]*$/.test(line);

// A line that is something other than the first line of a paragraph
function opensAnotherBlock(line) {
  return (
    INDENTED_CODE.test(line) ||
    FENCE_OPEN.test(line) ||
    BLOCK_QUOTE.test(line) ||
    isThematicBreak(line) ||
    LIST_ITEM.test(line) ||
    isHtmlBlock1To6(line) ||
    isCompleteTagLine(line)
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
    isThematicBreak(line) ||
    LIST_ITEM_IN_PARAGRAPH.test(line) ||
    isHtmlBlock1To6(line)
  );
}

function startsWithH1(content) {
  // A byte order mark is not part of the text; a line ends at LF, CRLF or CR
  const lines = content.replace(/^\ufeff/, '').split(/\r\n?|\n/);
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
