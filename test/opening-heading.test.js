const test = require('node:test');
const assert = require('node:assert/strict');
const { startsWithH1 } = require('../lib/opening-heading');
const { cleanMarkdownForDisplay } = require('../lib/clean-markdown');
const { ALL, generateOpenings } = require('./fixtures/openings');

// The oracle: a real CommonMark parser (the one under Docusaurus' remark-parse,
// a devDependency here; ESM, hence the dynamic import). A text opens with an H1
// when the first block node of its syntax tree is a heading of depth 1.
async function loadOracle() {
  const { fromMarkdown } = await import('mdast-util-from-markdown');
  const firstNode = (text) => fromMarkdown(text).children[0];
  return {
    opensWithH1: (text) => { const node = firstNode(text); return Boolean(node && node.type === 'heading' && node.depth === 1); },
    // The one deliberate exception. A text that opens with a link reference
    // definition ("[label]: /url") has that definition as its first node, so the
    // parser never says "H1". startsWithH1 does not parse definitions (their
    // grammar spans lines and needs the inline parser): it reads the line as the
    // start of a paragraph. Such an opening occurs in none of the posts this was
    // built against (a 45-post production blog, the default Docusaurus blog).
    isException: (text) => firstNode(text)?.type === 'definition',
  };
}

// A text as it is shown in a failure message (the generator has lines of a few million characters)
const show = (text) => (text.length > 300 ? `${JSON.stringify(text.slice(0, 120))}… (${text.length} characters)` : JSON.stringify(text));

test('startsWithH1: the plain cases', () => {
  for (const text of ['# Title\n\nBody.', '   # Title', '#', 'Title\n===\n\nBody.', 'Two line\ntitle\n=\nBody right under it.', '\n\n# After blank lines']) {
    assert.equal(startsWithH1(text), true, show(text));
  }
  for (const text of ['', '\n\n', 'Just text.\n\n# Later heading', '## Section', '#Title', '    # Indented code', 'Title\n---',
    'Text\n\n===', '===\nText', '```\n# in code\n```', 'Text:\n~~~\n===\n~~~', '> quote\n===', '- item\n===', '<div>\n===\n</div>']) {
    assert.equal(startsWithH1(text), false, show(text));
  }
});

test('startsWithH1 agrees with a CommonMark parser on every generated post opening', async () => {
  const oracle = await loadOracle();
  const openings = generateOpenings();
  let headings = 0;
  let exceptions = 0;
  const mismatches = [];
  for (const { text, kinds } of openings) {
    const expected = oracle.opensWithH1(text);
    if (expected) headings++;
    if (startsWithH1(text) === expected) continue;
    if (oracle.isException(text)) {
      exceptions++;
      assert.equal(kinds[0], 'reference definition', `exception outside its kind: ${show(text)}`);
      continue;
    }
    mismatches.push(`${show(text)}: parser ${expected}, startsWithH1 ${!expected}`);
  }
  assert.ok(openings.length > 20000, `only ${openings.length} openings generated`);
  assert.ok(headings > 1000 && headings < openings.length - 1000, `${headings} of ${openings.length} openings are H1: both answers must be well represented`);
  assert.deepEqual(mismatches.slice(0, 20), [], `${mismatches.length} openings disagree with the parser`);
  // The exception stays as narrow as it is today: a change that widens it fails here.
  assert.equal(exceptions, 24, 'openings covered by the reference-definition exception');
});

test('the caller: a post gets the title heading exactly when the parser finds no H1 at the top of its cleaned text', async () => {
  const oracle = await loadOracle();
  const TITLE = 'Front Matter Title';
  const clean = (raw, title) => cleanMarkdownForDisplay(raw, '/blog/post/', { title, assetBase: '/blog/', baseUrl: '/' });
  // What a real post has above its first block
  const PREFIXES = [
    '',
    '\n',
    "import { TwitterTweetEmbed } from 'react-twitter-embed';\n\n",
    '<!-- truncate -->\n\n',
    '{/* truncate */}\n',
  ];
  const TAILS = ['', '\n===', '\n\n===', '\n\nBody paragraph.\n\n## Later section', '\n# Heading right under'];
  let cases = 0;
  let withTitle = 0;
  const mismatches = [];
  for (const { text: block, kind } of ALL) {
    for (const prefix of PREFIXES) {
      for (const tail of TAILS) {
        const raw = `---\ntitle: ${TITLE}\nslug: post/\n---\n${prefix}${block}${tail}\n`;
        const body = clean(raw, '');
        const expectTitle = !oracle.opensWithH1(body);
        const expected = expectTitle ? `# ${TITLE}\n\n${body}` : body;
        const actual = clean(raw, TITLE);
        cases++;
        if (actual === expected) { if (expectTitle) withTitle++; continue; }
        if (oracle.isException(body)) { assert.equal(kind, 'reference definition', show(raw)); continue; }
        mismatches.push(`${show(raw)} -> ${show(actual.slice(0, 60))}, expected ${expectTitle ? 'the title heading' : 'no title heading'}`);
      }
    }
  }
  assert.ok(cases > 3000, `only ${cases} posts generated`);
  assert.ok(withTitle > 500 && withTitle < cases - 500, `${withTitle} of ${cases} posts get the title: both outcomes must be well represented`);
  assert.deepEqual(mismatches.slice(0, 20), [], `${mismatches.length} posts disagree with the parser`);
});

test('the deliberate exception: a reference definition on the first line is read as text', async () => {
  const oracle = await loadOracle();
  const text = '[foo]: /url\nTitle\n===\n';
  assert.equal(oracle.isException(text), true);
  assert.equal(oracle.opensWithH1(text), false); // the parser's first node is the definition
  assert.equal(startsWithH1(text), true); // read as a two-line paragraph closed by the underline
  // a line that only looks like a definition is ordinary text for both
  assert.equal(oracle.isException('[not a definition] text\n===\n'), false);
  assert.equal(startsWithH1('[not a definition] text\n===\n'), oracle.opensWithH1('[not a definition] text\n===\n'));
});
