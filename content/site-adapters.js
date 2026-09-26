// content/site-adapters.js
window.PPG = window.PPG || {};

(function () {
  class BaseAdapter {
    getInputElement() {
      throw new Error('chưa cài đặt');
    }

    readInput() {
      const el = this.getInputElement();
      if (!el) return '';
      if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') return el.value || '';
      return (el.innerText || el.textContent || '').replace(/\u00a0/g, ' ');
    }

    writeInput(text) {
      const el = this.getInputElement();
      if (!el) return;
      el.focus();

      // 1. Xử lý các thẻ truyền thống (như ChatGPT dùng textarea)
      if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        
        if (setter) setter.call(el, text);
        else el.value = text;
        
        el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      }

      // 2. Xử lý contenteditable (như Gemini)
      try {
        const selection = window.getSelection();
        const range = document.createRange();
        
        // Bôi đen toàn bộ nội dung cũ
        range.selectNodeContents(el);
        selection.removeAllRanges();
        selection.addRange(range);
        
        // Mô phỏng thao tác dán văn bản mới, framework sẽ tự động ghi nhận
        document.execCommand('insertText', false, text);
        
        // Kích hoạt sự kiện input
        el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      } catch (err) {
        console.warn('[PPG] Lỗi ghi đè contenteditable:', err);
        el.innerText = text;
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }

    interceptSend() {
      throw new Error('chưa cài đặt');
    }

    getResponseContainer() {
      return null;
    }

    _bindIntercept(onSend, isSendEvent) {
      let busy = false;
      const handler = async (e) => {
        if (!e.isTrusted) return;
        const sendTarget = isSendEvent(e);
        if (!sendTarget) return;

        if (busy) {
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }

        busy = true;
        e.preventDefault();
        e.stopImmediatePropagation();

        try {
          const allowed = await onSend();
          if (!allowed) return;

          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

          if (e.type === 'keydown') {
            const el = this.getInputElement();
            el?.focus();
            el?.dispatchEvent(
              new KeyboardEvent('keydown', {
                key: 'Enter',
                code: 'Enter',
                keyCode: 13,
                which: 13,
                bubbles: true,
                cancelable: true
              })
            );
          } else if (sendTarget instanceof Element) {
            sendTarget.click();
          }
        } finally {
          busy = false;
        }
      };

      window.addEventListener('click', handler, true);
      window.addEventListener('keydown', handler, true);
      window.addEventListener('submit', handler, true);
      return handler;
    }
  }

  function asElement(node) {
    if (!node) return null;
    if (node.nodeType === 1) return node;
    return node.parentElement;
  }

  function isEnterToSend(e, inputEl) {
    if (e.type !== 'keydown') return false;
    if (e.key !== 'Enter' || e.shiftKey) return false;
    if (!inputEl) return false;
    return inputEl === e.target || inputEl.contains(e.target);
  }

  class ChatGptAdapter extends BaseAdapter {
    getInputElement() {
      return (
        document.querySelector('#prompt-textarea') ||
        document.querySelector('div.ProseMirror[contenteditable="true"]') ||
        document.querySelector('div[contenteditable="true"][id*="prompt"]') ||
        document.querySelector('form textarea') ||
        document.querySelector('textarea')
      );
    }

    _sendButton(from) {
      const el = from && from.nodeType === 1 ? from : from && from.parentElement;
      if (!el || !el.closest) return null;
      return (
        el.closest('button[data-testid="send-button"]') ||
        el.closest('button[data-testid="composer-send-button"]') ||
        el.closest('button[aria-label="Send prompt"]') ||
        el.closest('button[aria-label*="Send" i]')
      );
    }

    interceptSend(onSend) {
      this._bindIntercept(onSend, (e) => {
        if (e.type === 'submit') return e.target;
        if (isEnterToSend(e, this.getInputElement())) return this.getInputElement();
        if (e.type === 'click') {
          const btn = this._sendButton(e.target);
          return btn || null;
        }
        return null;
      });
    }

    getResponseContainer() {
      const nodes = document.querySelectorAll('div[data-message-author-role="assistant"]');
      return nodes.length ? nodes[nodes.length - 1] : null;
    }
  }

  class ClaudeAdapter extends BaseAdapter {
    getInputElement() {
      return (
        document.querySelector('div.ProseMirror[contenteditable="true"]') ||
        document.querySelector('div[contenteditable="true"]') ||
        document.querySelector('textarea')
      );
    }

    interceptSend(onSend) {
      this._bindIntercept(onSend, (e) => {
        if (isEnterToSend(e, this.getInputElement())) return this.getInputElement();
        if (e.type === 'click') {
          const btn =
            asElement(e.target)?.closest?.('button[aria-label*="Send" i]') ||
            asElement(e.target)?.closest?.('button[aria-label*="Gửi" i]');
          return btn || null;
        }
        return null;
      });
    }

    getResponseContainer() {
      const nodes = document.querySelectorAll('div[data-is-streaming], div.font-claude-message');
      return nodes.length ? nodes[nodes.length - 1] : null;
    }
  }

  class GeminiAdapter extends BaseAdapter {
    getInputElement() {
      return (
        document.querySelector('rich-textarea textarea') ||
        document.querySelector('div.ql-editor[contenteditable="true"]') ||
        document.querySelector('div[contenteditable="true"]') ||
        document.querySelector('textarea')
      );
    }

    interceptSend(onSend) {
      this._bindIntercept(onSend, (e) => {
        if (isEnterToSend(e, this.getInputElement())) return this.getInputElement();
        if (e.type === 'click') {
          const el = asElement(e.target);
          const btn =
            el?.closest?.('button[aria-label*="Send" i]') ||
            el?.closest?.('button.send-button') ||
            el?.closest?.('button[aria-label*="Gửi" i]');
          return btn || null;
        }
        return null;
      });
    }

    getResponseContainer() {
      return document.querySelector('model-response, .conversation-container, main') || document.body;
    }
  }

  class GenericAdapter extends BaseAdapter {
    getInputElement() {
      const byId = document.querySelector('#prompt-input, #prompt-textarea, textarea[name="prompt"]');
      if (byId) return byId;
      const candidates = [
        ...document.querySelectorAll('textarea'),
        ...document.querySelectorAll('div[contenteditable="true"]')
      ];
      if (!candidates.length) return null;
      return candidates.reduce((best, el) => {
        const area = el.offsetWidth * el.offsetHeight;
        const bestArea = best ? best.offsetWidth * best.offsetHeight : 0;
        return area > bestArea ? el : best;
      }, null);
    }

    _isSendButton(target) {
      const el = target && target.nodeType === 1 ? target : target && target.parentElement;
      const btn = el && el.closest && el.closest('button, input[type="submit"], [data-ppg-send]');
      if (!btn) return null;
      if (btn.id === 'send-btn' || btn.hasAttribute('data-ppg-send')) return btn;
      const label = (btn.textContent || btn.value || btn.getAttribute('aria-label') || '').trim().toLowerCase();
      const sendWords = ['gửi', 'gui', 'send', 'submit'];
      return sendWords.some((w) => label.includes(w)) ? btn : null;
    }

    interceptSend(onSend) {
      this._bindIntercept(onSend, (e) => {
        if (isEnterToSend(e, this.getInputElement())) return this.getInputElement();
        if (e.type === 'click') return this._isSendButton(e.target);
        return null;
      });

      const bindDirect = () => {
        const btn = document.getElementById('send-btn') || document.querySelector('[data-ppg-send="true"]');
        if (!btn || btn.dataset.ppgBound === '1') return;
        btn.dataset.ppgBound = '1';
        btn.addEventListener(
          'click',
          async (e) => {
            if (!e.isTrusted) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            const allowed = await onSend();
            if (allowed) btn.click();
          },
          true
        );
      };
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bindDirect, { once: true });
      } else {
        bindDirect();
      }
      new MutationObserver(bindDirect).observe(document.documentElement, { childList: true, subtree: true });
    }

    getResponseContainer() {
      return document.getElementById('response') || document.body;
    }
  }

  function getAdapter(hostname) {
    if (hostname.includes('chatgpt.com') || hostname.includes('chat.openai.com')) return new ChatGptAdapter();
    if (hostname.includes('claude.ai')) return new ClaudeAdapter();
    if (hostname.includes('gemini.google.com')) return new GeminiAdapter();
    return new GenericAdapter();
  }

  PPG.getAdapter = getAdapter;
})();