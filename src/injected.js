(() => {
  'use strict';

  let anonymousStories = true;
  let bugFixes = false;

  const DM_EDITOR_CONTAINER = '[data-e2e="dm-new-input-editor"]';
  const DM_TEXTBOX_SELECTOR = '.public-DraftEditor-content[contenteditable="true"][role="textbox"]';

  // 0. Anonymous story viewing (blocks story view, play/stats, and telemetry requests)
  const TELEMETRY_HOSTS = [
    'analytics.tiktok.com',
    'mcs-va.tiktokv.com',
    'mcs-sg.tiktokv.com',
    'mon-va.tiktokv.com',
    'mon.tiktokv.com',
    'log-va.tiktokv.com',
  ];

  const STORY_POST_PATTERNS = [
    // Story view receipts
    /\/tiktok\/v1\/story\/view(\/|$)/i,
    /\/tiktok\/story\/view(\/|$)/i,
    /\/api\/story\/view(\/|$)/i,
    /\/api\/[^/]+\/story\/view(\/|$)/i,
    /\/api\/[^/]+\/story\/sec\//i,
    // Play / stats / interaction receipts
    /\/aweme\/v1\/aweme\/stats(\/|$)/i,
    /\/api\/item\/stats(\/|$)/i,
    /\/api\/[^/]+\/interaction\//i,
  ];

  function shouldBlockStoryRequest(rawUrl, method) {
    if (!anonymousStories || !rawUrl) return false;
    try {
      const parsed = new URL(String(rawUrl), location.href);
      const host = parsed.hostname.toLowerCase();

      if (TELEMETRY_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) {
        return true;
      }

      const isTikTokHost =
        host === 'tiktok.com' ||
        host.endsWith('.tiktok.com') ||
        host === 'tiktokv.com' ||
        host.endsWith('.tiktokv.com');

      if (isTikTokHost && String(method || 'GET').toUpperCase() === 'POST') {
        return STORY_POST_PATTERNS.some((re) => re.test(parsed.pathname));
      }
    } catch {
      return false;
    }
    return false;
  }

  const MOCK_OK_BODY = '{"status_code":0,"statusCode":0,"status_msg":""}';

  // Intercept fetch
  const originalFetch = window.fetch;
  if (typeof originalFetch === 'function') {
    window.fetch = function (input, init) {
      const url = typeof input === 'string' ? input : input?.url || '';
      const method = init?.method || (input instanceof Request ? input.method : 'GET');
      if (shouldBlockStoryRequest(url, method)) {
        return Promise.resolve(
          new Response(MOCK_OK_BODY, {
            status: 200,
            statusText: 'OK',
            headers: { 'Content-Type': 'application/json' },
          })
        );
      }
      return originalFetch.apply(this, arguments);
    };
  }

  // Intercept XMLHttpRequest
  const originalXhrOpen = XMLHttpRequest.prototype.open;
  const originalXhrSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url) {
    this._indietokMethod = method;
    this._indietokUrl = url;
    return originalXhrOpen.apply(this, arguments);
  };

  XMLHttpRequest.prototype.send = function () {
    if (shouldBlockStoryRequest(this._indietokUrl, this._indietokMethod)) {
      const xhr = this;
      const responseValue =
        xhr.responseType === 'json'
          ? { status_code: 0, statusCode: 0, status_msg: '' }
          : xhr.responseType === 'arraybuffer'
            ? new ArrayBuffer(0)
            : MOCK_OK_BODY;

      queueMicrotask(() => {
        try {
          Object.defineProperty(xhr, 'readyState', { value: 4, configurable: true });
          Object.defineProperty(xhr, 'status', { value: 200, configurable: true });
          Object.defineProperty(xhr, 'statusText', { value: 'OK', configurable: true });
          if (xhr.responseType === '' || xhr.responseType === 'text') {
            Object.defineProperty(xhr, 'responseText', { value: MOCK_OK_BODY, configurable: true });
          }
          Object.defineProperty(xhr, 'response', { value: responseValue, configurable: true });
        } catch {
          // Ignore non-configurable property errors
        }
        xhr.dispatchEvent(new Event('readystatechange'));
        xhr.dispatchEvent(new ProgressEvent('load'));
        xhr.dispatchEvent(new ProgressEvent('loadend'));
      });
      return;
    }
    return originalXhrSend.apply(this, arguments);
  };

  // Intercept navigator.sendBeacon
  if (navigator && typeof navigator.sendBeacon === 'function') {
    const originalSendBeacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function (url, data) {
      if (shouldBlockStoryRequest(url, 'POST')) {
        return true;
      }
      return originalSendBeacon(url, data);
    };
  }

  // 1. Notify content script on SPA navigation (pushState / replaceState)
  for (const method of ['pushState', 'replaceState']) {
    const original = history[method];
    if (typeof original === 'function') {
      history[method] = function (...args) {
        const result = original.apply(this, args);
        window.dispatchEvent(new CustomEvent('tiktok-fixer:nav'));
        return result;
      };
    }
  }

  // 2. Draft.js React Fiber helpers
  function getReactFiber(element) {
    if (!element) return null;
    for (const key of Object.keys(element)) {
      if (key.startsWith('__reactFiber$') || key.startsWith('__reactInternalInstance$')) {
        return element[key];
      }
    }
    return null;
  }

  function findDraftEditorTarget(container) {
    const textbox = container.querySelector(DM_TEXTBOX_SELECTOR);
    const root = container.querySelector('.DraftEditor-root') || textbox;
    let fiber = getReactFiber(root) || getReactFiber(textbox);
    let steps = 0;

    while (fiber && steps < 35) {
      const props = fiber.memoizedProps || fiber.stateNode?.props;
      if (props && props.editorState && typeof props.onChange === 'function') {
        return { props, instance: fiber.stateNode, textbox };
      }
      fiber = fiber.return;
      steps += 1;
    }
    return null;
  }

  function getEditorPlainText(editorState) {
    try {
      return editorState.getCurrentContent().getPlainText('\n') || '';
    } catch {
      return '';
    }
  }

  function createEditorStateWithText(editorState, text) {
    const EditorStateCtor = editorState.constructor;
    const content = editorState.getCurrentContent();
    const ContentStateCtor = content.constructor;
    const decorator = typeof editorState.getDecorator === 'function' ? editorState.getDecorator() : undefined;

    if (text === '') {
      return EditorStateCtor.createEmpty(decorator);
    }

    if (typeof ContentStateCtor.createFromText === 'function') {
      const newContent = ContentStateCtor.createFromText(text);
      if (typeof EditorStateCtor.createWithContent === 'function') {
        return EditorStateCtor.createWithContent(newContent, decorator);
      }
      return EditorStateCtor.push(editorState, newContent, 'insert-characters');
    }

    return EditorStateCtor.createEmpty(decorator);
  }

  function autoResizeTextarea(textarea) {
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, 120)}px`;
  }

  function findSendButton(container) {
    const inputArea = container.closest('[class*="DivInputAreaContainer"]') || container.parentElement;
    const row = inputArea?.parentElement;
    if (!row) return null;

    const explicit = row.querySelector('[data-e2e="dm-send-btn"], [data-e2e="message-send"]');
    if (explicit) return explicit;

    // The send icon sits outside the rounded input pill (inputArea)
    const outside = Array.from(row.children).filter((child) => child !== inputArea && !child.contains(inputArea));
    for (const el of outside) {
      const clickable = el.matches('button, [role="button"], svg') ? el : el.querySelector('button, [role="button"], svg');
      if (clickable) return clickable;
    }
    return null;
  }

  function hideOriginalChildren(container, textarea) {
    for (const child of Array.from(container.children)) {
      if (child !== textarea && child instanceof HTMLElement) {
        if (bugFixes) {
          if (child.style.display !== 'none') {
            child.style.setProperty('display', 'none', 'important');
          }
        } else if (child.style.display === 'none') {
          child.style.display = '';
        }
      }
    }
    const tb = container.querySelector(DM_TEXTBOX_SELECTOR);
    if (tb instanceof HTMLElement) {
      if (bugFixes) {
        if (tb.style.display !== 'none') {
          tb.style.setProperty('display', 'none', 'important');
        }
      } else if (tb.style.display === 'none') {
        tb.style.display = '';
      }
    }
  }

  function attachNativeTextarea(container) {
    if (!container) return;
    const existingTextarea = container.querySelector('.tiktok-fixer-dm-textarea');
    if (existingTextarea) {
      hideOriginalChildren(container, existingTextarea);
      return;
    }

    const hiddenTextbox = container.querySelector(DM_TEXTBOX_SELECTOR);
    const placeholder = hiddenTextbox?.getAttribute('aria-label') || 'Send a message...';

    const textarea = document.createElement('textarea');
    textarea.className = 'tiktok-fixer-dm-textarea';
    textarea.rows = 1;
    textarea.placeholder = placeholder;
    textarea.setAttribute('aria-label', placeholder);
    textarea.spellcheck = false;

    container.classList.add('tiktok-fixer-replaced');
    container.appendChild(textarea);
    hideOriginalChildren(container, textarea);

    let lastSyncedText = '';
    let ignoreDraftObserverUntil = 0;

    function syncTextareaToDraft() {
      const target = findDraftEditorTarget(container);
      if (!target) return;

      lastSyncedText = textarea.value;
      const currentStateText = getEditorPlainText(target.props.editorState);
      if (currentStateText === textarea.value) return;

      const nextState = createEditorStateWithText(target.props.editorState, textarea.value);
      if (target.instance && typeof target.instance.update === 'function') {
        target.instance.update(nextState);
      } else {
        target.props.onChange(nextState);
      }
    }

    function syncDraftToTextarea() {
      if (Date.now() < ignoreDraftObserverUntil) return;
      const target = findDraftEditorTarget(container);
      if (!target) return;

      const stateText = getEditorPlainText(target.props.editorState);
      if (stateText !== lastSyncedText && stateText !== textarea.value) {
        textarea.value = stateText;
        lastSyncedText = stateText;
        autoResizeTextarea(textarea);
      }
    }

    function resetTextareaAfterSend() {
      ignoreDraftObserverUntil = Date.now() + 800;
      lastSyncedText = '';
      textarea.value = '';
      autoResizeTextarea(textarea);
    }

    textarea.addEventListener('input', () => {
      autoResizeTextarea(textarea);
      syncTextareaToDraft();
    });

    textarea.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        if (textarea.value.trim() === '') return;

        syncTextareaToDraft();

        const sendBtn = findSendButton(container);
        if (sendBtn) {
          sendBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
          resetTextareaAfterSend();
          return;
        }

        const target = findDraftEditorTarget(container);
        if (target?.textbox) {
          target.textbox.dispatchEvent(
            new KeyboardEvent('keydown', {
              key: 'Enter',
              code: 'Enter',
              keyCode: 13,
              which: 13,
              bubbles: true,
              cancelable: true,
            })
          );
          resetTextareaAfterSend();
        }
      }
    });

    // Clicking the container focuses our native textarea
    container.addEventListener('mousedown', (event) => {
      if (event.target !== textarea) {
        event.preventDefault();
        textarea.focus();
      }
    });

    // Hook direct clicks on the external Send button
    const inputArea = container.closest('[class*="DivInputAreaContainer"]') || container.parentElement;
    const row = inputArea?.parentElement;
    if (row && !row.dataset.tiktokFixerSendHooked) {
      row.dataset.tiktokFixerSendHooked = '1';
      row.addEventListener(
        'click',
        (event) => {
          const el = event.target instanceof Element ? event.target : null;
          if (!el || (inputArea && inputArea.contains(el))) return;

          const sendBtn = findSendButton(container);
          if (sendBtn && (el === sendBtn || sendBtn.contains(el))) {
            if (textarea.value.trim() === '') {
              syncTextareaToDraft();
              event.preventDefault();
              event.stopImmediatePropagation();
              return;
            }
            resetTextareaAfterSend();
          }
        },
        true
      );
    }

    // Mirror external Draft.js changes (e.g. emojis picked from TikTok's emoji panel)
    const draftRoot = container.querySelector('.DraftEditor-root');
    if (draftRoot) {
      draftRoot.style.setProperty('display', 'none', 'important');
      const draftObserver = new MutationObserver(() => {
        syncDraftToTextarea();
      });
      draftObserver.observe(draftRoot, { childList: true, subtree: true, characterData: true });
    }

    // Also poll briefly when the user clicks outside the input (e.g. inside the emoji picker popup)
    document.addEventListener(
      'click',
      (event) => {
        if (!bugFixes) return;
        const el = event.target instanceof Element ? event.target : null;
        if (!el || container.contains(el)) return;
        if (
          el.closest(
            '[data-e2e*="emoji"], [class*="Emoji" i], [class*="emoji" i], [role="dialog"], [class*="Popover" i], [class*="Popup" i]'
          )
        ) {
          requestAnimationFrame(syncDraftToTextarea);
          setTimeout(syncDraftToTextarea, 50);
          setTimeout(syncDraftToTextarea, 150);
        }
      },
      true
    );
  }

  function scanForDmEditors() {
    const containers = document.querySelectorAll(DM_EDITOR_CONTAINER);
    for (const container of containers) {
      if (bugFixes) {
        attachNativeTextarea(container);
      } else {
        const ta = container.querySelector('.tiktok-fixer-dm-textarea');
        if (ta) {
          container.classList.remove('tiktok-fixer-replaced');
          hideOriginalChildren(container, ta);
        }
      }
    }
  }

  window.addEventListener('indietok:toggle', (event) => {
    if (typeof event.detail?.anonymousStories === 'boolean') {
      anonymousStories = event.detail.anonymousStories;
    }
    if (typeof event.detail?.bugFixes === 'boolean') {
      bugFixes = event.detail.bugFixes;
    }
    scanForDmEditors();
  });

  // Prevent duplicate/echoed audio when TikTok plays two videos simultaneously (e.g. DM preview + modal)
  function getVisibleMediaArea(media) {
    if (!(media instanceof Element)) return 0;
    const rect = media.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return 0;
    const style = window.getComputedStyle(media);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return 0;
    }
    return rect.width * rect.height;
  }

  function enforceSingleUnmutedMedia(triggerEl) {
    if (!bugFixes) return;

    const playingUnmuted = Array.from(document.querySelectorAll('video, audio')).filter(
      (m) => !m.paused && !m.ended && !m.muted && m.volume > 0
    );
    if (playingUnmuted.length <= 1) return;

    let winner = playingUnmuted[0];
    let bestArea = getVisibleMediaArea(winner);

    for (let i = 1; i < playingUnmuted.length; i += 1) {
      const candidate = playingUnmuted[i];
      const area = getVisibleMediaArea(candidate);
      if (area > bestArea || (area === bestArea && candidate === triggerEl)) {
        winner = candidate;
        bestArea = area;
      }
    }

    for (const media of playingUnmuted) {
      if (media !== winner) {
        media.pause();
      }
    }
  }

  document.addEventListener(
    'play',
    (event) => {
      if (event.target instanceof HTMLMediaElement) {
        enforceSingleUnmutedMedia(event.target);
      }
    },
    true
  );

  document.addEventListener(
    'volumechange',
    (event) => {
      if (event.target instanceof HTMLMediaElement && !event.target.paused && !event.target.muted) {
        enforceSingleUnmutedMedia(event.target);
      }
    },
    true
  );

  const bodyObserver = new MutationObserver(() => {
    scanForDmEditors();
  });

  function init() {
    scanForDmEditors();
    if (document.body) {
      bodyObserver.observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
