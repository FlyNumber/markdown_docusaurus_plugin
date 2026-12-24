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
3. **Rules** (ported from a production blog's local script, then made order-independent and fence-safe): title H1 from front matter unless the post opens with a heading; truncate markers; JSX `<img src={require()}>` → markdown image; tweet embed → link; `align="center"` wrappers unwrapped (paired match, so other `<div>`/`<p>` survive); `<em>` around an image dropped, whole-line `<em>` caption → `*…*`; admonitions → `**Type: Title**` + blockquote, parsed by line so a body starting on the line after a bare `:::note` is content and a block closes at its own colon run; relative `images/` and `img/` paths → absolute; runs of blank lines collapsed.
4. **A fence inside a quoted admonition** keeps the quote prefix on each line: the placeholder restore in `fence-transform.js` copies a `> ` prefix found in front of the placeholder. Docs never produce that shape, so docs are unaffected.
5. **Images**: one copy per blog folder, at the blog URL prefix plus the post's folder inside the blog directory. Not the docs scheme (one copy per route directory), which would duplicate a shared `images/` folder for every post on a trailing-slash site.
6. **Both trailing-slash forms** of a post twin are written (`post.md` and `post/index.md`), skipping a form that another route owns or that would land outside the build directory. Only the route's own form is advertised. Docs keep one twin per route to honour "no output change" (#13 stays open for docs).
7. **Dropdown**: `Root` looks for the docs header on pages under `docsPath` (unchanged) and otherwise for a blog post header: `article > header h1`, its `<header>`, and a `:scope > .markdown` sibling in the same article. Structural, because the `<html>` page class is updated after the DOM swap on client navigation. Selector logic lives in `lib/injection-target.js`.
8. **`llms.txt`**: blog posts under `## Blog` after `## Docs`; no blog posts → the 2.4.0 file exactly; no docs entries → no empty `## Docs`.
9. **One flat option**: `blog` (boolean, default `true`). `false` drops blog routes at build time and the blog header lookup at runtime.
10. **The runtime switch is on only when the site has a blog plugin.** `contentLoaded` publishes `blog: option !== false`; `allContentLoaded` (its data is merged over the former by Docusaurus) narrows it to sites where `allContent` holds `docusaurus-plugin-content-blog`. On a docs-only site `Root` therefore returns early on non-docs pages exactly as 2.4.0 did, with no observer looking for post headers.

## Out of scope

Images that sit next to a post outside `images/`/`img/`, writing both slash forms for docs (#13), `llms-full.txt`, tweet components other than `TwitterTweetEmbed`.

## Verification

`node --test` (unit tests per rule, `postBuild` on temp sites for default, `/blog/`-baseUrl, `trailingSlash: false`, mixed docs + blog, `blog: false`, collisions); every guarded line broken once on a scratch copy to see the suite fail. Real builds: a production blog (45 posts) built with its local script and with this branch, outputs compared file by file; a stock `create-docusaurus` 3.10.1 site (docs + blog + page, `future.v4`, React 19) built with 2.4.0 and with this branch, docs and page twins compared byte for byte; both checked in a browser for injection on hard load and client-side navigation. Codex review before the PR.
