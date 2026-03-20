/**
 * Kerika Context Detector
 * Detects the current board/card context from Kerika's DOM and URL.
 */
(function () {
  'use strict';

  const context = {
    boardId: null,
    boardName: null,
    cardId: null,
    cardTitle: null,
    cardStatus: null,
    isCardDetailOpen: false,
  };

  // Expose context globally for timer-injector
  window.__kerikaClockifyContext = context;

  function parseUrlContext() {
    const path = window.location.pathname;
    const segments = path.split('/').filter(Boolean);

    // URL pattern: /{accountId}/board/{boardId}/{cardId}
    if (segments.length >= 3 && segments[1] === 'board') {
      context.boardId = segments[2];
    }
    if (segments.length >= 4 && segments[3] && segments[3].startsWith('crd_')) {
      context.cardId = segments[3];
    } else {
      context.cardId = null;
    }
  }

  function readDomContext() {
    // Board name from toolbar
    const toolbar = document.querySelector('kerika-board-toolbar');
    if (toolbar) {
      const titleEl = toolbar.shadowRoot?.querySelector('.board-title') || toolbar.querySelector('.board-title');
      if (titleEl) {
        context.boardName = titleEl.textContent?.trim() || context.boardName;
      }
      // Try reading property
      if (toolbar.boardName) {
        context.boardName = toolbar.boardName;
      }
    }

    // Board page component
    const boardPage = document.querySelector('kerika-board-page');
    if (boardPage && boardPage.boardId) {
      context.boardId = boardPage.boardId;
    }

    // Card detail dialog
    const cardDialog = document.querySelector('card-detail-desktop-dialog');
    const cardDetails = document.querySelector('kerika-board-card-details');

    context.isCardDetailOpen = !!(cardDialog && cardDialog.offsetParent) || !!(cardDetails && cardDetails.offsetParent);

    if (cardDetails) {
      if (cardDetails.cardId) context.cardId = cardDetails.cardId;
      // Try to read title
      const titleEl = cardDetails.shadowRoot?.querySelector('.card-title') || cardDetails.querySelector('.card-title');
      if (titleEl) {
        context.cardTitle = titleEl.textContent?.trim() || context.cardTitle;
      }
    }
  }

  function updateContext() {
    parseUrlContext();
    readDomContext();
    window.__kerikaClockifyContext = { ...context };
  }

  // Initial detection
  updateContext();

  // Watch for URL changes (SPA navigation)
  let lastUrl = window.location.href;
  const urlObserver = new MutationObserver(() => {
    if (window.location.href !== lastUrl) {
      lastUrl = window.location.href;
      updateContext();
      window.dispatchEvent(new CustomEvent('kerika-clockify-context-changed', { detail: context }));
    }
  });
  urlObserver.observe(document.body, { childList: true, subtree: true });

  // Watch for card detail dialog open/close
  const dialogObserver = new MutationObserver(() => {
    const wasOpen = context.isCardDetailOpen;
    updateContext();
    if (wasOpen !== context.isCardDetailOpen) {
      window.dispatchEvent(new CustomEvent('kerika-clockify-context-changed', { detail: context }));
    }
  });
  dialogObserver.observe(document.body, { childList: true, subtree: true });

  // Periodic refresh (fallback)
  setInterval(updateContext, 2000);
})();
