(() => {
  'use strict';

  const api = typeof browser !== 'undefined' ? browser : chrome;
  const versionEl = document.getElementById('version');
  const storiesEl = document.getElementById('toggle-stories');
  const storiesDotEl = document.getElementById('stories-dot');
  const storiesStatusEl = document.getElementById('stories-status');
  const fixesEl = document.getElementById('toggle-fixes');
  const listEl = document.getElementById('fixes-list');

  if (versionEl && api.runtime?.getManifest) {
    const { version } = api.runtime.getManifest();
    if (version) {
      versionEl.textContent = version;
    }
  }

  function renderState(anonymousStories, bugFixes) {
    if (storiesEl) storiesEl.checked = anonymousStories;
    if (storiesDotEl) storiesDotEl.classList.toggle('is-off', !anonymousStories);
    if (storiesStatusEl) storiesStatusEl.textContent = anonymousStories ? 'Active' : 'Off';
    if (fixesEl) fixesEl.checked = bugFixes;
    if (listEl) listEl.classList.toggle('is-off', !bugFixes);
  }

  api.storage.local.get({ anonymousStories: true, bugFixes: false }, (res) => {
    renderState(res?.anonymousStories !== false, Boolean(res?.bugFixes));
  });

  if (storiesEl) {
    storiesEl.addEventListener('change', () => {
      const anonymousStories = storiesEl.checked;
      renderState(anonymousStories, fixesEl ? fixesEl.checked : false);
      api.storage.local.set({ anonymousStories });
    });
  }

  if (fixesEl) {
    fixesEl.addEventListener('change', () => {
      const bugFixes = fixesEl.checked;
      renderState(storiesEl ? storiesEl.checked : true, bugFixes);
      api.storage.local.set({ bugFixes });
    });
  }
})();
