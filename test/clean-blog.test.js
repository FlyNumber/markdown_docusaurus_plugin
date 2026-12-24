const { test } = require('node:test');
const assert = require('node:assert/strict');
const { cleanMarkdownForDisplay } = require('../lib/clean-markdown');
const {
  removeTruncateMarkers,
  convertJsxImages,
  convertTweetEmbeds,
  unwrapCenteredBlocks,
  convertEmphasisTags,
  convertAdmonitions,
  rewriteBlogImagePaths,
} = require('../lib/clean-blog');

const BLOG = { title: 'Post Title', assetBase: '/blog/', baseUrl: '/' };
const cleanPost = (input, blog = BLOG) => cleanMarkdownForDisplay(input, '/blog/post/', blog);

// --- title heading ---

test('blog: the front matter title becomes the H1 of the twin', () => {
  const out = cleanPost('---\ntitle: Post Title\nslug: post/\n---\n\nFirst paragraph.\n');
  assert.equal(out, '# Post Title\n\nFirst paragraph.\n');
});

test('blog: a post that opens with its own H1 does not get a second one', () => {
  const out = cleanPost('---\ntitle: Post Title\n---\n\n# Written Heading\n\nBody.\n');
  assert.equal(out, '# Written Heading\n\nBody.\n');
});

test('blog: no title, no heading added; a "# comment" opening a code block is not a heading', () => {
  assert.equal(cleanPost('Body only.\n', { ...BLOG, title: '' }), 'Body only.\n');
  const out = cleanPost('```sh\n# comment\n```\n');
  assert.equal(out, '# Post Title\n\n```sh\n# comment\n```\n');
});

// --- truncate markers ---

test('removeTruncateMarkers: HTML and MDX comment forms', () => {
  assert.equal(removeTruncateMarkers('a\n<!-- truncate -->\nb\n{/* truncate */}\nc<!--truncate-->'), 'a\n\nb\n\nc');
});

// --- JSX images ---

test('convertJsxImages: require() src with alt and width, any attribute order', () => {
  assert.equal(
    convertJsxImages(`<img src={require('./images/a.png').default} alt="An image" width="500" />`),
    '![An image](./images/a.png)'
  );
  assert.equal(
    convertJsxImages(`<img alt='Alt first' width="500" src={require("./images/b.png").default}/>`),
    '![Alt first](./images/b.png)'
  );
  assert.equal(convertJsxImages(`<img src={require('./images/c.png').default} />`), '![](./images/c.png)');
});

test('convertJsxImages: an alt containing ">" and a style object do not cut the tag short', () => {
  assert.equal(
    convertJsxImages(`<img style={{maxWidth: '100%'}} alt="a > b" src={require('./images/d.png').default} />`),
    '![a > b](./images/d.png)'
  );
});

test('convertJsxImages: @site/static resolves under the site baseUrl; plain <img src> is left alone', () => {
  assert.equal(
    convertJsxImages(`<img src={require('@site/static/img/e.png').default} alt="E" />`, '/blog/'),
    '![E](/blog/img/e.png)'
  );
  const plain = '<img src="/img/logo.png" alt="Logo" />';
  assert.equal(convertJsxImages(plain), plain);
});

// --- tweet embeds ---

test('convertTweetEmbeds: self-closing, expression and paired forms become a link', () => {
  const link = '[Twitter Post](https://twitter.com/i/status/1608817734875500550)';
  assert.equal(convertTweetEmbeds('<TwitterTweetEmbed tweetId="1608817734875500550" />'), link);
  assert.equal(convertTweetEmbeds(`<TwitterTweetEmbed options={{width: 400}} tweetId={'1608817734875500550'}/>`), link);
  assert.equal(convertTweetEmbeds('<TwitterTweetEmbed tweetId="1608817734875500550"></TwitterTweetEmbed>'), link);
});

test('blog: a tweet embed survives the component scrubber and its import is removed', () => {
  const out = cleanPost([
    "import { TwitterTweetEmbed } from 'react-twitter-embed';",
    '',
    '<div align="center">',
    '  <TwitterTweetEmbed tweetId="42" />',
    '</div>',
    '',
    '<OtherComponent prop="x" />',
    '',
    'After.',
  ].join('\n'), { ...BLOG, title: '' });
  assert.equal(out, '[Twitter Post](https://twitter.com/i/status/42)\n\nAfter.');
});

// --- centred wrappers and captions ---

test('unwrapCenteredBlocks: keeps the content of <div|p align="center">, drops indentation and <br />', () => {
  const input = [
    'Before.',
    '',
    `<div align="center" style={{marginBottom: '2rem'}}>`,
    '  <em>![Alt](./images/a.png)</em>',
    '  <br />',
    '  <em>The caption.</em>',
    '</div>',
    '',
    '<p align="center">',
    '  ![Other](./images/b.png)',
    '</p>',
    '',
    'After.',
  ].join('\n');
  assert.equal(
    convertEmphasisTags(unwrapCenteredBlocks(input)),
    'Before.\n\n![Alt](./images/a.png)\n\n*The caption.*\n\n![Other](./images/b.png)\n\nAfter.'
  );
});

test('unwrapCenteredBlocks: other divs and paragraphs are not touched', () => {
  const input = '<div class="note">\n  kept\n</div>\n<p>plain</p>';
  assert.equal(unwrapCenteredBlocks(input), input);
});

test('convertEmphasisTags: only a whole-line <em> caption becomes *text*; inline <em> stays', () => {
  assert.equal(convertEmphasisTags('<em>A caption</em>'), '*A caption*');
  assert.equal(convertEmphasisTags('Some <em>inline</em> text'), 'Some <em>inline</em> text');
});

// --- admonitions ---

test('convertAdmonitions: bare type, spaced title and bracket title', () => {
  assert.equal(convertAdmonitions(':::warning\nBe careful.\n:::'), '**Warning**\n> Be careful.');
  assert.equal(
    convertAdmonitions(':::tip Lucky Numbers\nLine one.\nLine two.\n:::\n\nAfter.'),
    '**Tip: Lucky Numbers**\n> Line one.\n> Line two.\n\nAfter.'
  );
  assert.equal(
    convertAdmonitions(':::info[Update, September 2026]\nResolved.\n:::'),
    '**Info: Update, September 2026**\n> Resolved.'
  );
});

test('convertAdmonitions: blank padding inside the block is dropped, inner blank lines become ">"', () => {
  assert.equal(
    convertAdmonitions(':::note\n\nFirst.\n\nSecond.\n\n:::\n'),
    '**Note**\n> First.\n>\n> Second.\n'
  );
});

test('convertAdmonitions: a body on the line after a bare opener is content, not the title', () => {
  // Two blocks in a row: each closes at its own ":::" and the text between them stays outside.
  const input = ':::note\nCheck the rates page.\n:::\n\n### Heading\n\nText.\n\n:::info Key Features\n- One\n- Two\n:::\n';
  assert.equal(
    convertAdmonitions(input),
    '**Note**\n> Check the rates page.\n\n### Heading\n\nText.\n\n**Info: Key Features**\n> - One\n> - Two\n'
  );
});

test('convertAdmonitions: nested blocks (outer has more colons) and indented blocks', () => {
  assert.equal(
    convertAdmonitions('::::tip Outer\nIntro.\n:::note\nInner.\n:::\n::::'),
    '**Tip: Outer**\n> Intro.\n> **Note**\n> > Inner.'
  );
  assert.equal(
    convertAdmonitions('- item\n\n  :::note\n  Inside a list.\n  :::\n'),
    '- item\n\n  **Note**\n  > Inside a list.\n'
  );
});

test('convertAdmonitions: an opener with no closing line is left as written', () => {
  const input = ':::note\nNever closed.\n';
  assert.equal(convertAdmonitions(input), input);
});

test('blog: a code block inside an admonition is quoted line by line and left intact', () => {
  const out = cleanPost(':::tip Example\nRun this:\n```sh\nnpm test\n\n# done\n```\nThen read on.\n:::\n\nAfter.\n', { ...BLOG, title: '' });
  assert.equal(out, '**Tip: Example**\n> Run this:\n> ```sh\n> npm test\n>\n> # done\n> ```\n> Then read on.\n\nAfter.\n');
});

test('blog: a code block that ends an admonition leaves one blank line before what follows', () => {
  const out = cleanPost(':::info\nSee:\n```js\nrun();\n```\n:::\n\nAfter.\n', { ...BLOG, title: '' });
  assert.equal(out, '**Info**\n> See:\n> ```js\n> run();\n> ```\n\nAfter.\n');
});

test('blog: admonition and truncate syntax shown inside a code block is not converted', () => {
  const input = '```md\n:::note\nExample\n:::\n<!-- truncate -->\n```\n';
  assert.equal(cleanPost(input, { ...BLOG, title: '' }), input);
});

// --- image paths ---

test('rewriteBlogImagePaths: ./images/, images/ and img/ become absolute under the asset base', () => {
  assert.equal(
    rewriteBlogImagePaths('![A](./images/a.png) ![B](images/sub/b.png) ![C](./img/c.png)', '/blog/'),
    '![A](/blog/images/a.png) ![B](/blog/images/sub/b.png) ![C](/blog/img/c.png)'
  );
  const untouched = '![D](https://ex.test/images/d.png) ![E](/static/e.png) ![F](./other/f.png)';
  assert.equal(rewriteBlogImagePaths(untouched, '/blog/'), untouched);
});

// --- whole post ---

const POST = [
  '---',
  'title: "Launch: the new thing"',
  'slug: launch/',
  'tags: [news]',
  '---',
  '',
  'Intro paragraph.',
  '',
  '<!-- truncate -->',
  '',
  '<p align="center">',
  `  <em><img src={require('./images/shot.png').default} alt="A screenshot" width="500" /></em>`,
  '  <br />',
  '  <em>What it looks like.</em>',
  '</p>',
  '',
  '<div align="center">',
  '<iframe ',
  '    width="360"',
  '    src="https://www.youtube-nocookie.com/embed/abc123XYZ_-" ',
  '    title="Demo video"',
  '    allowFullScreen>',
  '</iframe>',
  '</div>',
  '',
  "import { TwitterTweetEmbed } from 'react-twitter-embed';",
  '',
  '<div align="center">',
  '  <TwitterTweetEmbed tweetId="1800587809029530028" />',
  '</div>',
  '',
  ':::info[Update, May 2026]',
  '',
  'Now faster.',
  '',
  ':::',
  '',
  '![Inline](images/inline.png)',
  '',
  '```js',
  "import x from 'y';",
  ':::note',
  '```',
  '',
  'The end.',
  '',
].join('\n');

test('blog: a whole post comes out as plain markdown', () => {
  const out = cleanMarkdownForDisplay(POST, '/blog/launch/', { title: 'Launch: the new thing', assetBase: '/blog/', baseUrl: '/blog/' });
  assert.equal(out, [
    '# Launch: the new thing',
    '',
    'Intro paragraph.',
    '',
    '![A screenshot](/blog/images/shot.png)',
    '',
    '*What it looks like.*',
    '',
    'Watch the video: [Demo video](https://www.youtube.com/watch?v=abc123XYZ_-)',
    '',
    '[Twitter Post](https://twitter.com/i/status/1800587809029530028)',
    '',
    '**Info: Update, May 2026**',
    '> Now faster.',
    '',
    '![Inline](/blog/images/inline.png)',
    '',
    '```js',
    "import x from 'y';",
    ':::note',
    '```',
    '',
    'The end.',
    '',
  ].join('\n'));
});

test('docs: the same source without the blog argument gets none of the blog rules (2.4.0 output)', () => {
  const out = cleanMarkdownForDisplay(POST, '/docs/launch/');
  // Byte-for-byte what 2.4.0 produced for this input.
  assert.equal(out, [
    'Intro paragraph.',
    '',
    '<!-- truncate -->',
    '',
    '<p align="center">',
    `  <em><img src={require('./images/shot.png').default} alt="A screenshot" width="500" /></em>`,
    '  <br />',
    '  <em>What it looks like.</em>',
    '</p>',
    '',
    '<div align="center">',
    '<iframe ',
    '    width="360"',
    '    src="https://www.youtube-nocookie.com/embed/abc123XYZ_-" ',
    '    title="Demo video"',
    '    allowFullScreen>',
    '</iframe>',
    '</div>',
    '',
    '',
    '<div align="center">',
    '  ',
    '</div>',
    '',
    ':::info[Update, May 2026]',
    '',
    'Now faster.',
    '',
    ':::',
    '',
    '![Inline](images/inline.png)',
    '',
    '```js',
    "import x from 'y';",
    ':::note',
    '```',
    '',
    'The end.',
    '',
  ].join('\n'));
});
