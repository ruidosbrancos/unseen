(() => {
  'use strict';

  const api = typeof browser !== 'undefined' ? browser : chrome;
  let anonymousStories = true;
  let bugFixes = false;

  function applySettings(anonStories, fixesEnabled) {
    anonymousStories = anonStories;
    bugFixes = fixesEnabled;
    document.documentElement.classList.toggle('indietok-fixes-enabled', fixesEnabled);
    window.dispatchEvent(
      new CustomEvent('indietok:toggle', {
        detail: { anonymousStories: anonStories, bugFixes: fixesEnabled },
      })
    );
    if (fixesEnabled) {
      ensureRepostTabVisible();
    }
  }

  api.storage?.local?.get({ anonymousStories: true, bugFixes: false }, (res) => {
    applySettings(res?.anonymousStories !== false, Boolean(res?.bugFixes));
  });

  api.storage?.onChanged?.addListener((changes, area) => {
    if (area === 'local') {
      const nextAnon = 'anonymousStories' in changes ? changes.anonymousStories.newValue !== false : anonymousStories;
      const nextFixes = 'bugFixes' in changes ? Boolean(changes.bugFixes.newValue) : bugFixes;
      applySettings(nextAnon, nextFixes);
    }
  });

  const REPOST_TAB_SELECTOR = '[data-e2e="repost-tab"]';
  const OTHER_TABS_SELECTOR = '[data-e2e="videos-tab"], [data-e2e="favorites-tab"], [data-e2e="liked-tab"]';
  const BROWSE_CLOSE_SELECTOR = '[data-e2e="browse-close"], button[aria-label="Fechar"], button[aria-label="Close"]';

  let wasOnRepostTab = false;
  let pendingRepostRestore = false;
  let lastUrl = location.href;
  let restoreTimers = [];

  function clearRestoreTimers() {
    for (const id of restoreTimers) {
      clearTimeout(id);
    }
    restoreTimers = [];
  }

  function isVideoUrl(url) {
    return /\/(video|photo)\/\d+/.test(url);
  }

  function getProfileKey(url) {
    const match = url.match(/\/@([^/?#]+)/);
    return match ? match[1].toLowerCase() : '';
  }

  function isRepostTabSelected() {
    const tab = document.querySelector(REPOST_TAB_SELECTOR);
    return Boolean(tab && tab.getAttribute('aria-selected') === 'true');
  }

  function updateTabMemory() {
    if (isVideoUrl(location.href) || pendingRepostRestore) return;
    if (isRepostTabSelected()) {
      wasOnRepostTab = true;
    } else if (document.querySelector(`${OTHER_TABS_SELECTOR}[aria-selected="true"]`)) {
      wasOnRepostTab = false;
    }
  }

  function ensureRepostTabVisible() {
    if (!bugFixes) return;
    const tabs = document.querySelectorAll(REPOST_TAB_SELECTOR);
    for (const tab of tabs) {
      if (tab.style.display === 'none') {
        tab.style.display = '';
      }
      if (tab.hidden) {
        tab.hidden = false;
      }
      if (tab.getAttribute('aria-hidden') === 'true') {
        tab.removeAttribute('aria-hidden');
      }
      const computed = window.getComputedStyle(tab);
      if (computed.display === 'none') {
        tab.style.setProperty('display', 'flex', 'important');
      }
    }
  }

  function tryRestoreRepostTab() {
    if (!bugFixes) return;
    ensureRepostTabVisible();
    if (!pendingRepostRestore) return;

    const tab = document.querySelector(REPOST_TAB_SELECTOR);
    if (!tab) return;

    if (tab.getAttribute('aria-selected') !== 'true') {
      tab.click();
    }
  }

  function scheduleRepostTabChecks() {
    clearRestoreTimers();
    tryRestoreRepostTab();
    requestAnimationFrame(tryRestoreRepostTab);
    for (const delay of [50, 150, 350, 700, 1200]) {
      restoreTimers.push(setTimeout(tryRestoreRepostTab, delay));
    }
    restoreTimers.push(
      setTimeout(() => {
        tryRestoreRepostTab();
        pendingRepostRestore = false;
        restoreTimers = [];
      }, 2000)
    );
  }

  function handleUrlChange() {
    const currentUrl = location.href;
    if (currentUrl === lastUrl) return;

    const wasVideo = isVideoUrl(lastUrl);
    const isVideo = isVideoUrl(currentUrl);
    const prevProfile = getProfileKey(lastUrl);
    const nextProfile = getProfileKey(currentUrl);
    lastUrl = currentUrl;

    if (!wasVideo && isVideo) {
      clearRestoreTimers();
      if (wasOnRepostTab || isRepostTabSelected()) {
        wasOnRepostTab = true;
        pendingRepostRestore = true;
      }
    } else if (wasVideo && !isVideo) {
      if (wasOnRepostTab) {
        pendingRepostRestore = true;
      }
      scheduleRepostTabChecks();
    } else {
      clearRestoreTimers();
      if (prevProfile !== nextProfile) {
        wasOnRepostTab = false;
      }
      pendingRepostRestore = false;
      scheduleRepostTabChecks();
    }
  }

  document.addEventListener(
    'click',
    (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;

      if (target.closest(REPOST_TAB_SELECTOR)) {
        wasOnRepostTab = true;
        return;
      }
      if (target.closest(OTHER_TABS_SELECTOR)) {
        clearRestoreTimers();
        pendingRepostRestore = false;
        wasOnRepostTab = false;
        return;
      }
      if (target.closest(BROWSE_CLOSE_SELECTOR)) {
        if (wasOnRepostTab) {
          pendingRepostRestore = true;
        }
        scheduleRepostTabChecks();
      }
    },
    true
  );

  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape' && isVideoUrl(location.href) && wasOnRepostTab) {
        pendingRepostRestore = true;
        scheduleRepostTabChecks();
      }
    },
    true
  );

  window.addEventListener('popstate', () => {
    handleUrlChange();
    scheduleRepostTabChecks();
  });

  window.addEventListener('tiktok-fixer:nav', () => {
    handleUrlChange();
    scheduleRepostTabChecks();
  });

  const observer = new MutationObserver((mutations) => {
    updateTabMemory();

    for (const mutation of mutations) {
      if (mutation.type === 'attributes') {
        const target = mutation.target;
        if (target instanceof Element) {
          if (target.matches(REPOST_TAB_SELECTOR)) {
            ensureRepostTabVisible();
            if (pendingRepostRestore && target.getAttribute('aria-selected') !== 'true') {
              tryRestoreRepostTab();
            }
          } else if (
            pendingRepostRestore &&
            target.matches(OTHER_TABS_SELECTOR) &&
            target.getAttribute('aria-selected') === 'true'
          ) {
            tryRestoreRepostTab();
          }
        }
      } else if (mutation.type === 'childList' && mutation.addedNodes.length > 0) {
        for (const node of mutation.addedNodes) {
          if (node instanceof Element) {
            if (node.matches(REPOST_TAB_SELECTOR) || node.querySelector(REPOST_TAB_SELECTOR)) {
              tryRestoreRepostTab();
              break;
            }
          }
        }
      }
    }
  });

  function startObserver() {
    ensureRepostTabVisible();
    updateTabMemory();
    if (document.body) {
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['style', 'hidden', 'aria-hidden', 'aria-selected'],
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startObserver, { once: true });
  } else {
    startObserver();
  }
})();
