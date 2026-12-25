// Post openings for the differential test of lib/opening-heading.js: building
// blocks a blog post can start with, combined with each other, with and without
// a blank line between them. Deterministic: no randomness.

// kind → the block texts of that kind (a block may span several lines)
const BLOCKS = {
  'ATX H1': ['# Title', '#  Spaced  title  ', '   # Three spaces in', '# Closed #', '#\tTabbed', '#', '# ', '# # #'],
  'ATX other level': ['## Section', '###### Six', '##'],
  'ATX look-alike': ['#Title', '    # Four spaces in', '\\# Escaped', '####### Seven hashes', ' #Title', '\t# Tab in'],
  'Setext H1': [
    'Title\n===', 'Title\n=', 'Title\n   ===   ', 'Two line\ntitle\n===', '   Indented title\n===',
    'Title  \n===\t', 'Title\n    indented line\n===',
  ],
  'Setext H2': ['Title\n---', 'Title\n-', 'Title\n   --  '],
  'Setext look-alike': ['Title\n    ===', 'Title\n= =', 'Title\n=== x', 'Title\n\t===', 'Title\n=-'],
  paragraph: [
    'Just a paragraph.', 'Line one\nline two', '*Emphasis first*', '**Note**',
    '[Twitter Post](https://twitter.com/i/status/1)', '![Alt text](/blog/images/a.png)',
    'Trailing spaces  ', 'Watch the video: [Demo](https://www.youtube.com/watch?v=abc)',
    '\\- not a list', '&gt; not a quote', '| a | b |\n| - | - |',
    // a no-break space is text: a line holding only one is not a blank line
    '\u00a0', 'Title\n\u00a0',
  ],
  'underline alone': ['===', '=', '---', '***', '___', '- - -', '_ _ _', '***  ', '==', '= = =', '--', '   ===', '    ===', '\t==='],
  // three or more of one marker, with nothing but spaces and tabs around them, and what falls just short of that
  'thematic break or look-alike': [
    '*\t*\t*', '   ***', '    ***', '**', '__', '* *', '*-*', '**_', '*** x', '* * x', '_ _ _ _', ' *  * *\t', '*\u00a0*\u00a0*',
    // where a list marker cannot answer for the line: tabs between and after underscores, a tab in front, plus signs
    '_\t_\t_', '___\t', '\t***', '+++',
  ],
  'fenced code': [
    '```\ncode\n```', '```js\n# not a heading\n===\n```', '~~~text\n===\nDone\n~~~',
    '~~~\n# x\n~~~', '```\nleft open', '````\n```\n````', '   ```\n===\n   ```', '~~~ a~b\n===', '```\n===',
  ],
  'fence look-alike': ['``` a`b', '``inline`` code first', '    ```', '``', '~~'],
  'indented code': ['    indented code', '\tTabbed code', '    Title\n===', '  \tSpaces then tab'],
  'HTML or JSX': [
    '<div>', '<div align="center">', '<div>\ncontent\n</div>', '<p>text</p>', '<!-- a comment -->',
    '<em>inline</em> text', '<Component prop="x" />', '<Tabs>', '</div>', '<br />', '</Tabs>',
    '<img src="a.png" alt="A" />', '<img src={require(\'./a.png\').default} alt="A" />',
    '<details>', '<span>x</span>', '<pre>', '<a href="https://ex.test">link</a>', '<a href="x">',
    '<DIV>', '<h1>Title</h1>', '<script>', '<!DOCTYPE html>', '<?php ?>', '<![CDATA[x]]>',
    '<Component prop={x} />', '<my-element attr>', '<a b="c"d>', '<div', '< div>', '<b>bold</b>', '<em>',
    // names that only begin with an HTML block name
    '<TitleBar prop="x" />', '<divider', '<div-x>', '<div/x>', '<pre/>', '</pre>', '<PRE>',
    // the CDATA opening is the one case-sensitive start
    '<![cdata[x]]>', '<![CDATA[',
    // a tag alone on its line: attribute forms as the parser's tokenizer reads them
    '<a href=x/y>', '<a href=x?y=z>', '<a b=c/>', "<a b='c'/>", '<a b="c"/ >', '<a b=c d=e>', '<a b = c>', '<a b=>',
    '<a b==c>', '<a b="c"=d>', '<a :b _c=1 d.e-f:g=2>', '<a/ >', '<a / >', '</a/>', '</a b>', '<a b=c"d>',
    "<a b=c'd>", '<a b=c`d>', '<a b=c<d>', "<a b='c' d>", "<a b='c'd>", '<a b=c/d/>', '<a b="c" >  ', '<a b="c>',
    '<a b = "c">', '<a b="it\'s">', '<a b=c=>', '<a b=c="d">', '<a_b>', '<a:b>', '<div/>', '</div/>',
    // indentation in front of a tag or of markup: up to three spaces, and a no-break space is not indentation
    '  <Comp prop="x" />', '   <a href="x">', '\u00a0<Comp />', '   <!-- indented comment -->', '  <?x', ' <!X',
  ],
  'import or export': ["import X from 'y';", 'export const a = 1;'],
  'block quote': ['> quote', '> quote\ncontinued', '>', '   > three spaces in', '> # Quoted heading', '>quote', '    > four in'],
  list: [
    '- item', '* item', '+ item', '1. item', '2. item', '1) item', '-', '*', '+', '- item\n  more', '10. item',
    '- # Heading in a list', '-item', '1.item', '1.', '- [ ] task', '*\titem', '1234567890. item',
    // a no-break space is content, not the space after the marker
    '- \u00a0item', '1. \u00a0item', '-\u00a0item',
  ],
  'truncate marker': ['<!-- truncate -->', '{/* truncate */}'],
  admonition: [':::note', ':::tip Title', ':::info[Title]', ':::note\nBody\n:::'],
  // The one deliberate exception of the test (see opening-heading.test.js)
  'reference definition': ['[foo]: /url', '[foo]: /url "title"', '[foo]:\n/url', '[not a definition] text'],
};

const ALL = Object.entries(BLOCKS).flatMap(([kind, texts]) => texts.map(text => ({ kind, text })));
const pick = (texts) => texts.map(text => {
  const block = ALL.find(item => item.text === text);
  if (!block) throw new Error(`block is not in BLOCKS: ${JSON.stringify(text)}`);
  return block;
});

// What can follow a first block: one block for every way a line can continue,
// close or cut into the paragraph above it.
const FOLLOWERS = pick([
  '# Title', '#', '## Section', '#Title', 'Title\n===', 'Title\n---', 'Just a paragraph.', '===', '=', '   ===',
  '    ===', '\t===', '---', '--', '***', '- - -', '= = =', '```\ncode\n```', '~~~text\n===\nDone\n~~~', '``` a`b',
  '    indented code', '\tTabbed code', '<div>', '<!-- a comment -->', '<em>inline</em> text',
  '<Component prop="x" />', '<a href="x">', '<pre>', '</div>', '> quote', '>', '- item', '-', '*', '1. item',
  '2. item', '-item', ':::note', '<!-- truncate -->', '[foo]: /url',
]);

// Three-block openings: one or two of each kind that decides where a paragraph ends.
const CORE = pick([
  '# Title', '## Section', 'Title\n===', 'Title\n---', 'Just a paragraph.', '===', '---',
  '~~~text\n===\nDone\n~~~', '    indented code', '<div>', '> quote', '- item',
]);

const JOINS = ['\n', '\n\n'];
// A line of markers long enough to run a regex with a repeated group out of
// stack (V8 gives up a little past two million repeats)
const LONG_LINE = 3000000;
const LEADS = ['', '\n', '  \n\n', '\ufeff', '\ufeff\n'];

// → [{ text, kinds }]
function generateOpenings() {
  const openings = [];
  const add = (parts, joins, lead = '') => {
    let text = lead + parts[0].text;
    for (let i = 1; i < parts.length; i++) text += joins[i - 1] + parts[i].text;
    openings.push({ text: text + '\n', kinds: parts.map(part => part.kind) });
  };
  for (const a of ALL) for (const lead of LEADS) add([a], [], lead);
  for (const a of ALL) for (const b of FOLLOWERS) for (const j of JOINS) add([a, b], [j]);
  for (const a of FOLLOWERS) for (const b of ALL) for (const j of JOINS) add([a, b], [j]);
  // a paragraph, any block right under it or after a blank line, then an underline:
  // does that block end the paragraph before the underline can close it?
  const [paragraph, underline] = pick(['Just a paragraph.', '===']);
  for (const b of ALL) for (const j1 of JOINS) for (const j2 of JOINS) add([paragraph, b, underline], [j1, j2]);
  for (const a of CORE) for (const b of CORE) for (const c of CORE) {
    for (const j1 of JOINS) for (const j2 of JOINS) add([a, b, c], [j1, j2]);
  }
  // Other line endings: the two-block openings of the core set again, with
  // carriage returns and with CRLF.
  for (const a of CORE) for (const b of FOLLOWERS) for (const j of JOINS) {
    for (const lineEnding of ['\r', '\r\n']) {
      const text = `${a.text}${j}${b.text}\n`.replace(/\n/g, lineEnding);
      openings.push({ text, kinds: [a.kind, b.kind] });
    }
  }
  // One very long line: a thematic break at the top and under a paragraph, in
  // each line-ending form, and the same line with a letter at its end (text).
  for (const marker of ['*', '_']) {
    const run = marker.repeat(LONG_LINE);
    for (const text of [
      `${run}\n`, `\ufeff${run}\n`, `A\n${run}\n===\n`, `A\r${run}\r===\r`, `A\r\n${run}\r\n===\r\n`,
      `${run}x\n===\n`, `A\n${run}x\n===\n`,
    ]) openings.push({ text, kinds: ['long line'] });
  }
  return openings;
}

module.exports = { BLOCKS, ALL, generateOpenings };
