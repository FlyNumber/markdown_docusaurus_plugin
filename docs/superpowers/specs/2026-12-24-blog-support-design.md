# First-class blog support — design

Date: 2026-12-24. Target release: 2.5.0.

## Intent

Blog posts should get what docs pages get (a clean markdown twin, the Open Markdown dropdown, the alternate link, an `llms.txt` entry) from the published package, so a Docusaurus blog no longer needs a local build script and a copied `Root` to cover them. A docs-only site must see no change at all.

## Found before designing

- Docusaurus (3.2+) gives blog post routes the same `metadata.sourceFilePath` as docs, stamps every route with `plugin: { name, id }`, and passes the loaded plugins (with their options) and `localizationDir` to `postBuild`. Checked on 3.10.1 by dumping the `postBuild` arguments of a real blog.
- So 2.4.0 already wrote one twin per blog post, cleaned with the docs rules. Missing: the title, blog syntax (truncate marker, admonitions, tweet embeds, centred JSX images), `./images/` paths and the image folder, the second trailing-slash form, and the dropdown.
- The classic theme renders a post page as `<article><header><h1>…</header><div class="markdown">…`. Docs keep the header inside `.markdown`; list, tag and author pages use `<h2>`; a standalone markdown page has `<article><header><h1>` too (the MDX loader wraps a content title in `<header>`) but no `.markdown` child.

## Decided

1. **Detection at build time: `route.plugin.name === 'docusaurus-plugin-content-blog'`.** No path option. The blog's URL prefix (`baseUrl` + `routeBasePath`) and content folder (`path`) come from that plugin instance's options, matched by id; a translated post resolves against `<localizationDir>/docusaurus-plugin-content-blog[-<id>]`. If the plugin list is missing, the Docusaurus defaults (`blog`, `blog`) are assumed.
2. **Blog rules run only for blog routes.** `cleanMarkdownForDisplay(content, routeDir, blog)`; every new rule sits behind `if (blog)`, including the `youtube-nocookie` iframe form. Docs output is byte-identical to 2.4.0 (tested on a fixture and on a real docs tree).
3. **Rules** (ported from a production blog's local script, then made order-independent and fence-safe): title H1 (the title the blog plugin parsed, found by permalink in its loaded content; the front matter line is the fallback) unless the post opens with an ATX or Setext H1; a truncate marker alone on its line; JSX `<img src={require()}>` → markdown image; tweet embed → link; `align="center"` wrappers unwrapped (paired match, so other `<div>`/`<p>` survive); `<em>` around an image dropped, whole-line `<em>` caption → `*…*`; admonitions → `**Type: Title**` + blockquote, parsed by line so a body starting on the line after a bare `:::note` is content and a block closes at its own colon run; relative `images/` and `img/` paths → absolute; runs of blank lines collapsed.
4. **A fence inside a quoted admonition** keeps the quote prefix on each line: the placeholder restore in `fence-transform.js` copies a `> ` prefix found in front of the placeholder. The behaviour is opt-in (`quoteAware`), passed only for blog posts.
5. **Images**: one copy per blog folder, at the blog URL prefix plus the post's folder inside the blog directory. Not the docs scheme (one copy per route directory), which would duplicate a shared `images/` folder for every post on a trailing-slash site. The copy does not overwrite files already in the build, skips `.md`/`.mdx` files and stays inside the build directory.
6. **Both trailing-slash forms** of a post twin are written (`post.md` and `post/index.md`). The second form is skipped when a file already exists there or when it would land outside the build directory, and a failed write is logged without undoing the twin. Only the route's own form is advertised. Docs keep one twin per route to honour "no output change" (#13 stays open for docs).
7. **Dropdown**: `Root` looks for the docs header on pages under `docsPath` (unchanged) and otherwise for a blog post header: `article > header h1`, its `<header>`, and a `:scope > #__blog-post-container` sibling in the same article (the id the classic theme puts on a post page's body, and the hook Docusaurus' feed generator uses; present in 3.0.0 and on `main`). Structural, because the `<html>` page class is updated after the DOM swap on client navigation. Selector logic lives in `lib/injection-target.js`.
8. **`llms.txt`**: blog posts under `## Blog` after `## Docs`; no blog posts → the 2.4.0 file exactly; no docs entries → no empty `## Docs`.
9. **One flat option**: `blog` (boolean, default `true`). `false` drops blog routes at build time and the blog header lookup at runtime.
10. **The runtime switch exists only when the site has a blog plugin.** `contentLoaded` publishes the same keys as 2.4.0; `allContentLoaded` (its data is merged over the former by Docusaurus) adds `blog: true` when `allContent` holds `docusaurus-plugin-content-blog` and the option is not `false`. `Root` defaults the switch to off, so a docs-only site has the same global data and the same early return on non-docs pages as 2.4.0.
11. **Review rounds** (Codex, two): second round added: second slash forms written in a pass of their own after every route's twin and dropped when two posts claim one path; title lookup by source file (permalinks do not carry the site's trailing-slash setting) and collapsed to one line; Setext detection by first paragraph; escaped brackets in image alt text; a closing colon run at least as long as the opener; linked image folders dereferenced. Declined: containment against symlinks placed inside the build directory, inline-code protection for the image rule, and the `/blog/a/` versus `/blog/a/index` URL ambiguity that `getMarkdownUrl` already had. First round: added the containment, no-overwrite and failure-isolation rules above, the linear-time admonition opener, blank lines around a converted admonition, CRLF and BOM handling for posts, dedent instead of trim inside centred wrappers, bracketed image alt text, and a root cleanup in `Root` when the injected article is swapped out.

## Out of scope

Images that sit next to a post outside `images/`/`img/`, writing both slash forms for docs (#13), `llms-full.txt`, tweet components other than `TwitterTweetEmbed`.

## Verification

`node --test` (unit tests per rule, `postBuild` on temp sites for default, `/blog/`-baseUrl, `trailingSlash: false`, mixed docs + blog, `blog: false`, collisions); every guarded line broken once on a scratch copy to see the suite fail. Real builds: a production blog (45 posts) built with its local script and with this branch, outputs compared file by file; a stock `create-docusaurus` 3.10.1 site (docs + blog + page, `future.v4`, React 19) built with 2.4.0 and with this branch, docs and page twins compared byte for byte; both checked in a browser for injection on hard load and client-side navigation. Codex review before the PR.
