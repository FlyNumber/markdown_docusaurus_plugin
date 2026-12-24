const { transformOutsideCodeFences } = require('./fence-transform');
const {
  removeTruncateMarkers,
  convertJsxImages,
  convertTweetEmbeds,
  unwrapCenteredBlocks,
  convertEmphasisTags,
  convertAdmonitions,
  rewriteBlogImagePaths,
  collapseBlankLines,
} = require('./clean-blog');

const youtubeSrcRe = /\bsrc\s*=\s*["']https:\/\/www\.youtube\.com\/embed\/([a-zA-Z0-9_-]+)[^"']*["']/;
const youtubeAnySrcRe = /\bsrc\s*=\s*["']https:\/\/www\.youtube(?:-nocookie)?\.com\/embed\/([a-zA-Z0-9_-]+)[^"']*["']/;

const tabItemPattern = /<TabItem\b([^>]*)>([\s\S]*?)<\/TabItem>/g;
const valueAttrRe = /\bvalue\s*=\s*["']([^"']*)["']/;
const labelAttrRe = /\blabel\s*=\s*["']([^"']*)["']/;

function convertTabsToMarkdown(content) {
  const tabsPattern = /<Tabs[^>]*>([\s\S]*?)<\/Tabs>/g;

  return content.replace(tabsPattern, (fullMatch, tabsContent) => {
    const result = [];
    tabItemPattern.lastIndex = 0;
    let match;
    while ((match = tabItemPattern.exec(tabsContent)) !== null) {
      const [, attrs, itemContent] = match;
      const labelMatch = attrs.match(labelAttrRe);
      if (!labelMatch) continue;
      const label = labelMatch[1];

      const cleanContent = itemContent
        .split('\n')
        .map(line => line.replace(/^\s{4}/, ''))
        .join('\n')
        .trim();

      result.push(`**${label}:**\n\n${cleanContent}`);
    }

    if (result.length === 0) return fullMatch;
    return result.join('\n\n---\n\n');
  });
}

function convertDetailsToMarkdown(content) {
  const detailsPattern = /<details(?:\s[^>]*)?>\s*<summary[^>]*>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/g;

  return content.replace(detailsPattern, (fullMatch, summaryHtml, body) => {
    const summaryText = summaryHtml.replace(/<[^>]+>/g, '').trim();
    const cleanBody = body.replace(/^\s*\n/, '').replace(/\n\s*$/, '');
    return `### ${summaryText}\n\n${cleanBody}`;
  });
}

// Does the text open with a level-one heading: an ATX "# Heading" (up to three
// spaces of indentation), or a Setext one, opening lines of text closed by an
// "=" underline (the paragraph that follows needs no blank line before it)?
// A code block ends the opening paragraph, so a "===" inside one is code,
// whether the block is the first thing in the post or comes right under a line
// of text.
function startsWithH1(content) {
  if (/^ {0,3}#[ \t]+\S/.test(content)) return true;
  const firstBlock = /^(?:[^\n]*\S[^\n]*(?:\n|$))+/.exec(content);
  if (!firstBlock) return false;
  const lines = firstBlock[0].replace(/\n$/, '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (/^ {0,3}(?:`{3}|~{3})/.test(lines[i])) return false;
    if (i > 0 && /^ {0,3}=+[ \t]*$/.test(lines[i])) return true;
  }
  return false;
}

// `blog` is set only for blog posts: { title, assetBase, baseUrl }. Without it
// the output is exactly what docs pages have always had; every blog rule below
// sits behind `if (blog)`.
function cleanMarkdownForDisplay(content, routeDir, blog) {
  // The blog rules work line by line; a post saved with Windows line endings
  // would slip past them, so its twin is written with plain newlines.
  // A byte order mark would hide the front matter from the line below.
  if (blog) content = content.replace(/^\ufeff/, '').replace(/\r\n/g, '\n');

  // Strip YAML front matter (always at top, before any fence)
  content = content.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');

  content = transformOutsideCodeFences(content, cleanSegment, { quoteAware: Boolean(blog) });

  function cleanSegment(segment) {
    // Remove import statements (default, named multi-line, and side-effect)
    segment = segment.replace(
      /^import\s+(?:[\s\S]*?from\s+)?['"][^'"\n]*['"];?\s*$/gm,
      ''
    );

    if (blog) {
      segment = removeTruncateMarkers(segment);
      // Before the docs image rule below, so that a blog image always goes
      // through the same conversion (and path encoding) whatever wraps it
      segment = convertJsxImages(segment, blog.baseUrl);
    }

    // Convert HTML images: <p align="center"><img src={require('./path').default} alt="..." /></p>
    segment = segment.replace(
      /<p align="center">\s*\n?\s*<img src=\{require\(['"]([^'"]+)['"]\)\.default\} alt="([^"]*)"(?:\s+width="[^"]*")?\s*\/>\s*\n?\s*<\/p>/g,
      (match, imagePath, alt) => {
        const cleanPath = imagePath.replace('@site/static/', '/');
        return `![${alt}](${cleanPath})`;
      }
    );

    // Convert YouTube iframes to text links (attribute order independent, single or double quotes)
    segment = segment.replace(
      /<iframe([^>]*)>[\s\S]*?<\/iframe>/g,
      (fullMatch, attrs) => {
        const srcMatch = attrs.match(blog ? youtubeAnySrcRe : youtubeSrcRe);
        if (!srcMatch) return fullMatch;
        const titleMatch = attrs.match(/\btitle\s*=\s*["']([^"']*)["']/);
        const title = titleMatch ? titleMatch[1] : 'Video';
        return `Watch the video: [${title}](https://www.youtube.com/watch?v=${srcMatch[1]})`;
      }
    );

    // Clean HTML5 video tags
    segment = segment.replace(
      /<video[^>]*>\s*<source src=["']([^"']+)["'][^>]*>\s*<\/video>/g,
      '<video controls>\n  <source src="$1" type="video/mp4" />\n  <p>Video demonstration: $1</p>\n</video>'
    );

    // Remove <Head> components with structured data
    segment = segment.replace(/<Head>[\s\S]*?<\/Head>/g, '');

    // Convert Tabs/TabItem to readable markdown (preserve content)
    segment = convertTabsToMarkdown(segment);

    // Convert details/summary to readable markdown (preserve content)
    segment = convertDetailsToMarkdown(segment);

    // A tweet embed becomes a link before the component scrubber would drop it
    if (blog) segment = convertTweetEmbeds(segment);

    // Remove custom React/MDX components (paired tags use a backreference so different
    // sibling components do not produce orphan close tags)
    segment = segment.replace(/<([A-Z]\w*)\b[^>]*?(?:\/>|>[\s\S]*?<\/\1>)/g, '');

    if (blog) {
      segment = unwrapCenteredBlocks(segment);
      segment = convertEmphasisTags(segment);
      segment = convertAdmonitions(segment);
      // Blog images live in one folder per blog directory, not one per route
      segment = rewriteBlogImagePaths(segment, blog.assetBase);
      return collapseBlankLines(segment);
    }

    // Convert relative image paths to absolute paths using route URL directory
    segment = segment.replace(
      /!\[([^\]]*)\]\((\.\/)?img\/([^)]+)\)/g,
      (match, alt, relPrefix, filename) => `![${alt}](${routeDir}img/${filename})`
    );

    return segment;
  }

  // Remove any leading blank lines
  content = content.replace(/^\s*\n/, '');

  // The theme renders a post's front matter title as the page <h1>; the twin
  // needs it too unless the post already opens with its own heading.
  if (blog && blog.title && !startsWithH1(content)) {
    content = `# ${blog.title}\n\n${content}`;
  }

  return content;
}

module.exports = {
  cleanMarkdownForDisplay,
  convertTabsToMarkdown,
  convertDetailsToMarkdown,
};
