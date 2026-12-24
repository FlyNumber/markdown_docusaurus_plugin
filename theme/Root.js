// theme/Root.js - Plugin-provided theme component
import React, { useEffect, useRef } from 'react';
import { useLocation } from '@docusaurus/router';
import { createRoot } from 'react-dom/client';
import { usePluginData } from '@docusaurus/useGlobalData';
import MarkdownActionsDropdown from '../components/MarkdownActionsDropdown';
import { decodeHashSafely } from '../lib/decode-hash';
import { isDocsPage, findInjectionHeader } from '../lib/injection-target';

// root.unmount() must not run while React is rendering or committing. Our
// effect cleanup runs inside React's commit phase, so a synchronous unmount
// there triggers "Attempted to synchronously unmount a root while React was
// already rendering" (issue #12). Deferring to a macrotask moves it out.
function unmountLater(root) {
  setTimeout(() => root.unmount(), 0);
}

export default function Root({ children }) {
  const { hash, pathname } = useLocation();
  // validateOptions guarantees the default instance exists; the fallback keeps a
  // site rendering (with default docsPath) rather than crashing if it ever does not.
  // `blog` is published only when the site has a blog plugin and the option is on.
  const { docsPath = '/docs/', blog = false, aiProviders, aiPrompt } =
    usePluginData('markdown-source-plugin') || {};
  const dropdownRootRef = useRef(null);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!hash) return;

    const scrollToElement = () => {
      const id = decodeHashSafely(hash);
      if (!id) return false;
      const element = document.getElementById(id);
      if (element) {
        element.scrollIntoView({ behavior: 'smooth' });
        return true;
      }
      return false;
    };

    if (scrollToElement()) return;

    const timeoutIds = [100, 300, 500, 1000].map(delay =>
      setTimeout(scrollToElement, delay)
    );
    window.addEventListener('load', scrollToElement, { once: true });

    return () => {
      timeoutIds.forEach(clearTimeout);
      window.removeEventListener('load', scrollToElement);
    };
  }, [hash]);

  // Inject dropdown button into the article header: a docs page under docsPath,
  // or a blog post page anywhere on the site (found by its DOM structure).
  useEffect(() => {
    const docsPage = isDocsPage(pathname, docsPath);
    if (!docsPage && !blog) return;

    const findHeader = () => findInjectionHeader(document, { docsPage, blog });

    const cleanup = () => {
      if (dropdownRootRef.current) {
        unmountLater(dropdownRootRef.current);
        dropdownRootRef.current = null;
      }
      if (containerRef.current) {
        containerRef.current.remove();
        containerRef.current = null;
      }
    };

    const injectDropdown = () => {
      const articleHeader = findHeader();
      if (!articleHeader) return false;

      // Check if already injected in this header
      if (articleHeader.querySelector('.markdown-actions-container')) return true;

      // Unmount previous root if it exists (e.g., was on stale DOM that got swapped)
      if (dropdownRootRef.current) {
        unmountLater(dropdownRootRef.current);
        dropdownRootRef.current = null;
      }

      const container = document.createElement('div');
      container.className = 'markdown-actions-container';
      articleHeader.appendChild(container);
      containerRef.current = container;

      const root = createRoot(container);
      root.render(<MarkdownActionsDropdown aiProviders={aiProviders} aiPrompt={aiPrompt} />);
      dropdownRootRef.current = root;

      return true;
    };

    // Try immediate injection (works when content is already rendered)
    injectDropdown();

    // Always observe DOM changes — on client-side navigation, Docusaurus
    // uses startTransition so the old page DOM may still be present when
    // this effect runs. The observer catches the real content swap and
    // re-injects if the dropdown was lost with the stale DOM.
    const observer = new MutationObserver(() => {
      // The article we injected into has been swapped out (navigation from a
      // post to a page with no dropdown): release its root now instead of
      // keeping it on detached DOM until the next navigation.
      if (containerRef.current && !containerRef.current.isConnected) cleanup();
      const header = findHeader();
      if (header && !header.querySelector('.markdown-actions-container')) {
        injectDropdown();
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      cleanup();
    };
  }, [pathname, docsPath, blog, aiProviders, aiPrompt]);

  return <>{children}</>;
}
