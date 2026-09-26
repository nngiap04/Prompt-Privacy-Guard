window.PPG = window.PPG || {};

(function () {
  class ResponseWatcher {
    constructor(store) {
      this.store = store;
      this.observer = null;
      this.timeout = null;
    }

    watch(ignoredContainer) {
      const stableRoot = document.querySelector('main') || document.body;
      if (this.observer) return;

      this.observer = new MutationObserver(() => {
        clearTimeout(this.timeout);
        this.timeout = setTimeout(() => this._restoreIn(stableRoot), 100);
      });
      
      this.observer.observe(stableRoot, { childList: true, subtree: true, characterData: true });
      this._restoreIn(stableRoot);
    }

    stop() {
      if (this.observer) {
        this.observer.disconnect();
        this.observer = null;
      }
      clearTimeout(this.timeout);
    }

    _restoreIn(root) {
      const tokens = this.store.allTokens();
      if (!tokens.length) return;

      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const nodes = [];
      let node;
      
      while ((node = walker.nextNode())) {
        if (node.nodeValue && node.nodeValue.indexOf(String.fromCharCode(91)) !== -1) {
          nodes.push(node);
        }
      }

      for (const textNode of nodes) {
        let originalText = textNode.nodeValue;
        let replacedText = originalText;

        for (const token of tokens) {
          if (replacedText.indexOf(token) !== -1) {
            const resolved = this.store.resolve(token);
            if (resolved) {
              replacedText = replacedText.split(token).join(resolved);
            }
          } else {
            const core = token.replace(new RegExp('^' + String.fromCharCode(91) + '|' + String.fromCharCode(93) + '$', 'g'), '');
            const patternStr = '\\s*' + String.fromCharCode(92, 120, 53, 66) + '\\s*' + core + '\\s*' + String.fromCharCode(92, 120, 53, 68) + '\\s*';
            const fallbackRegex = new RegExp(patternStr, 'g');
            
            if (fallbackRegex.test(replacedText)) {
              const resolved = this.store.resolve(token);
              if (resolved) {
                replacedText = replacedText.replace(fallbackRegex, resolved);
              }
            }
          }
        }

        if (replacedText !== originalText) {
          textNode.nodeValue = replacedText;
        }
      }
    }
  }

  PPG.ResponseWatcher = ResponseWatcher;
})();