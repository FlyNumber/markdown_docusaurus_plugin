const fs = require('fs-extra');
const path = require('path');
const { getMarkdownUrl, getHtmlOutputPath, getOtherSlashForm } = require('./lib/markdown-path');
const { cleanMarkdownForDisplay } = require('./lib/clean-markdown');
const { recordImgMapping } = require('./lib/img-mapping');
const { normalizeAiOptions } = require('./lib/ai-providers');
const { insertAlternateLink } = require('./lib/html-head');
const { extractTitle, extractFrontMatterTitle, renderLlmsTxt } = require('./lib/llms-txt');
const { BLOG_PLUGIN_NAME, isBlogRoute, getBlogPostTitle, getBlogPostAssets } = require('./lib/blog-routes');
const { isInside, resolvesInside } = require('./lib/path-inside');

const MARKDOWN_FILE = /\.mdx?$/i;

// Blog image folders are copied without replacing anything already in the build
// (a page, a twin, a static file). Item by item the filter leaves out markdown
// sources (by name, and by the file a link points at) and anything whose
// destination would follow a link out of the build directory; `refused`
// collects the latter for the log.
function blogImageCopyOptions(outDir, refused) {
  return {
    overwrite: false,
    errorOnExist: false,
    // Follow a linked folder so the filter sees every real file
    dereference: true,
    filter: async (source, dest) => {
      if (MARKDOWN_FILE.test(source)) return false;
      if (MARKDOWN_FILE.test(await fs.realpath(source).catch(() => source))) return false;
      if (await resolvesInside(outDir, dest)) return true;
      refused.push(dest);
      return false;
    },
  };
}

/**
 * Docusaurus plugin to copy raw markdown files to build output
 * This allows users to view markdown source by appending .md to URLs
 */

// Flatten nested Docusaurus route tree into a flat array
function flattenRoutes(routes) {
  return routes.flatMap(route => [
    route,
    ...(route.routes ? flattenRoutes(route.routes) : []),
  ]);
}

// Strip baseUrl prefix from a URL path to get build-relative path
function stripBaseUrl(urlPath, baseUrl) {
  if (baseUrl !== '/' && urlPath.startsWith(baseUrl)) {
    return urlPath.slice(baseUrl.length);
  }
  return urlPath.startsWith('/') ? urlPath.slice(1) : urlPath;
}

// Normalize docsPath option to a consistent format for pathname matching
// Accepts: '/docs/', '/docs', 'docs', '/' → returns '/docs/' or '/'
function normalizeDocsPath(input) {
  if (!input || typeof input !== 'string') return '/docs/';
  if (input === '/') return '/';
  let p = input;
  if (!p.startsWith('/')) p = '/' + p;
  if (!p.endsWith('/')) p += '/';
  return p;
}

module.exports = function markdownSourcePlugin(context, options = {}) {
  return {
    name: 'markdown-source-plugin',

    // Provide theme components from the plugin (eliminates need for manual copying)
    getThemePath() {
      return path.resolve(__dirname, './theme');
    },

    async contentLoaded({ actions }) {
      // Plain JSON only: this is serialized into the client bundle and read by
      // theme/Root.js through usePluginData('markdown-source-plugin').
      actions.setGlobalData({
        docsPath: normalizeDocsPath(options.docsPath),
        ...normalizeAiOptions(options),
      });
    },

    // Runs after every plugin has loaded its content; what is set here is
    // merged over the data above. The theme looks for blog post headers only
    // when told to, and it is told only when the site has a blog: a docs-only
    // site publishes the same global data, and runs the same code, as before
    // blog support.
    async allContentLoaded({ allContent, actions }) {
      if (options.blog !== false && allContent?.[BLOG_PLUGIN_NAME]) {
        actions.setGlobalData({ blog: true });
      }
    },

    async postBuild({ outDir, routes, baseUrl, siteConfig, i18n, plugins, localizationDir }) {
      console.log('[markdown-source-plugin] Processing markdown source files...');

      const config = siteConfig || context.siteConfig || {};
      // A locale may be served from its own domain (i18n.localeConfigs[locale].url)
      const locales = i18n || context.i18n || {};
      const localeUrl = locales.localeConfigs?.[locales.currentLocale]?.url;
      const siteUrl = String(localeUrl || config.url || '').replace(/\/$/, '');

      // Flatten nested routes and filter to markdown sources. Blog posts are the
      // routes owned by the blog plugin; `blog: false` leaves them out entirely.
      const blogEnabled = options.blog !== false;
      const allRoutes = flattenRoutes(routes);
      const mdRoutes = allRoutes.filter(route => {
        const src = route.metadata?.sourceFilePath;
        if (!src || !(src.endsWith('.md') || src.endsWith('.mdx'))) return false;
        return blogEnabled || !isBlogRoute(route);
      });
      const blogPostCount = mdRoutes.filter(isBlogRoute).length;

      console.log(`[markdown-source-plugin] Found ${mdRoutes.length} markdown routes`);
      if (blogPostCount > 0) {
        console.log(`[markdown-source-plugin] ${blogPostCount} of them are blog posts`);
      }

      let copiedCount = 0;
      let linkedCount = 0;
      const llmsEntries = []; // { title, url } per docs/page twin, in route order
      const blogLlmsEntries = []; // the same for blog posts
      const imgDirsToCopy = new Map(); // sourceImgDir -> Set<destImgDir>
      const blogImgDirsToCopy = new Map(); // the same for blog image folders
      const secondFormTwins = new Map(); // destPath -> [cleaned content of each post that wants it]

      for (const route of mdRoutes) {
        const sourceRelPath = route.metadata.sourceFilePath;
        const sourcePath = path.join(context.siteDir, sourceRelPath);

        // Get route URL directory for image path rewriting
        const routeDir = route.path.endsWith('/')
          ? route.path
          : route.path.replace(/[^/]+$/, '');

        // Construct the fetch URL the client dropdown will request
        const fetchUrl = getMarkdownUrl(route.path);

        // Strip baseUrl to get build-relative path
        const buildRelPath = stripBaseUrl(fetchUrl, baseUrl);
        const destPath = path.join(outDir, buildRelPath);

        const blogAssets = isBlogRoute(route)
          ? getBlogPostAssets({ route, plugins, siteDir: context.siteDir, baseUrl, localizationDir })
          : null;

        try {
          await fs.ensureDir(path.dirname(destPath));
          const content = await fs.readFile(sourcePath, 'utf8');
          // Docusaurus' parsed title when the blog plugin's content is at hand,
          // else the front matter line read here.
          const blogTitle = blogAssets
            ? getBlogPostTitle({ route, plugins }) || extractFrontMatterTitle(content)
            : '';
          const cleanedContent = blogAssets
            ? cleanMarkdownForDisplay(content, routeDir, {
                title: blogTitle,
                assetBase: blogAssets.assetBase,
                baseUrl,
              })
            : cleanMarkdownForDisplay(content, routeDir);
          await fs.writeFile(destPath, cleanedContent, 'utf8');
          copiedCount++;
          console.log(`  ✓ Processed: ${sourceRelPath} → ${buildRelPath}`);

          // A page can be opened with or without the trailing slash, and many
          // hosts answer both. Write the twin for the other form as well
          // (/docs/foo/index.md and /docs/foo.md), so the dropdown and the
          // assistant links work whichever form is in the address bar.
          // Only the route's own form is advertised. The second one is written
          // after every route has its own twin (see further down).
          const otherForm = getOtherSlashForm(route.path);
          const otherUrl = otherForm && getMarkdownUrl(otherForm);
          const insideSite = otherUrl && (baseUrl === '/' || otherUrl.startsWith(baseUrl));
          const otherDest = insideSite ? path.join(outDir, stripBaseUrl(otherUrl, baseUrl)) : null;
          if (otherDest && isInside(outDir, otherDest)) {
            secondFormTwins.set(otherDest, [...(secondFormTwins.get(otherDest) || []), cleanedContent]);
          }

          // Advertise the twin: <link rel="alternate" type="text/markdown"> in the
          // page's built HTML, and an entry for llms.txt.
          const absoluteMdUrl = siteUrl + fetchUrl;
          (blogAssets ? blogLlmsEntries : llmsEntries).push({
            title: blogTitle || extractTitle(content, route.path),
            url: absoluteMdUrl,
          });
          const htmlRelPath = stripBaseUrl(getHtmlOutputPath(route.path, config.trailingSlash), baseUrl);
          const htmlPath = path.join(outDir, htmlRelPath);
          if (await fs.pathExists(htmlPath)) {
            const html = await fs.readFile(htmlPath, 'utf8');
            const linked = insertAlternateLink(html, absoluteMdUrl);
            if (linked !== html) {
              await fs.writeFile(htmlPath, linked, 'utf8');
              linkedCount++;
            }
          }
        } catch (error) {
          console.error(`  ✗ Failed to process ${sourceRelPath}:`, error.message);
        }

        // A blog post's images/ and img/ folders are published once per blog
        // folder, at the URL the cleaned markdown points to.
        if (blogAssets) {
          for (const { source, urlPath } of blogAssets.imageDirs) {
            const dest = path.join(outDir, stripBaseUrl(urlPath, baseUrl));
            if (isInside(outDir, dest)) recordImgMapping(blogImgDirsToCopy, source, dest);
          }
          continue;
        }

        // Track img directories near this source file for copying. A single source
        // dir may need to be copied to multiple destinations when sibling docs in the
        // same dir are routed to different URL spaces (e.g. via slug:).
        const sourceDir = path.dirname(sourcePath);
        const imgDir = path.join(sourceDir, 'img');
        const imgOutRelDir = stripBaseUrl(routeDir, baseUrl);
        recordImgMapping(imgDirsToCopy, imgDir, path.join(outDir, imgOutRelDir, 'img'));
      }

      // Second slash form of blog post twins. It is a convenience copy, so it
      // gives way to everything else: it comes after all the routes' own twins,
      // never replaces a file that is already there, is dropped when two posts
      // would claim the same path, and a failed write is only reported.
      for (const [dest, contents] of secondFormTwins) {
        if (contents.length !== 1) continue;
        try {
          if (!(await fs.pathExists(dest))) {
            await fs.ensureDir(path.dirname(dest));
            await fs.writeFile(dest, contents[0], 'utf8');
          }
        } catch (error) {
          console.error(`  ✗ Failed to write ${path.relative(outDir, dest)}:`, error.message);
        }
      }

      console.log(`[markdown-source-plugin] Successfully processed ${copiedCount} markdown files`);
      console.log(`[markdown-source-plugin] Added <link rel="alternate" type="text/markdown"> to ${linkedCount} pages`);

      if (options.llmsTxt !== false) {
        const llmsPath = path.join(outDir, 'llms.txt');
        await fs.writeFile(
          llmsPath,
          renderLlmsTxt({
            title: config.title || 'Documentation',
            tagline: config.tagline,
            entries: llmsEntries,
            blogEntries: blogLlmsEntries,
          }),
          'utf8'
        );
        console.log(`[markdown-source-plugin] Wrote llms.txt with ${llmsEntries.length + blogLlmsEntries.length} entries`);
      }

      // Copy image directories. Each source dir may have multiple destinations.
      console.log('[markdown-source-plugin] Copying image directories...');
      let imgDirCount = 0;
      const copyJobs = [
        ...[...imgDirsToCopy].map(([source, dests]) => ({ source, dests, blog: false })),
        ...[...blogImgDirsToCopy].map(([source, dests]) => ({ source, dests, blog: true })),
      ];
      for (const { source, dests, blog } of copyJobs) {
        if (!(await fs.pathExists(source))) continue;
        // For a blog only a directory is an image folder: a file that merely
        // has the name is skipped. (Docs keep the check they always had.)
        if (blog && !(await fs.stat(source)).isDirectory()) continue;
        const imageCount = fs.readdirSync(source).length;
        for (const dest of dests) {
          try {
            const refused = [];
            await fs.copy(source, dest, blog ? blogImageCopyOptions(outDir, refused) : undefined);
            if (refused.length > 0) {
              console.error(`  ✗ Not copied, the destination is a link out of the build directory: ${refused.map(item => path.relative(outDir, item)).join(', ')}`);
              if (refused.includes(dest)) continue;
            }
            console.log(`  ✓ Copied: ${path.relative(context.siteDir, source)} → ${path.relative(outDir, dest)} (${imageCount} files)`);
            imgDirCount++;
          } catch (error) {
            console.error(`  ✗ Failed to copy ${path.relative(context.siteDir, source)} → ${path.relative(outDir, dest)}:`, error.message);
          }
        }
      }
      console.log(`[markdown-source-plugin] Successfully copied ${imgDirCount} image directories`);
    },
  };
};

// Docusaurus calls this at config load and uses the return value as the
// plugin's options verbatim (it does not add `id` afterwards, and global data
// is keyed by `options.id`), so default the id here. Validation throws so a
// typo in aiProviders/aiPrompt fails `docusaurus build` with a clear message.
function validateOptions({ options = {} }) {
  const id = options.id ?? 'default';
  if (id !== 'default') {
    throw new Error(
      `[markdown-source-plugin] Unsupported plugin id ${JSON.stringify(options.id)}: ` +
      'only one instance is supported and its id must be "default" (theme/Root.js reads the default instance).'
    );
  }
  normalizeDocsPath(options.docsPath);
  normalizeAiOptions(options);
  if (options.llmsTxt !== undefined && typeof options.llmsTxt !== 'boolean') {
    throw new Error(`[markdown-source-plugin] llmsTxt must be true or false, got ${JSON.stringify(options.llmsTxt)}.`);
  }
  if (options.blog !== undefined && typeof options.blog !== 'boolean') {
    throw new Error(`[markdown-source-plugin] blog must be true or false, got ${JSON.stringify(options.blog)}.`);
  }
  return { ...options, id };
}

module.exports.validateOptions = validateOptions;
