// ui/confirm-dialog.js — hộp thoại xác nhận, dùng Shadow DOM để không xung đột CSS với trang chủ
window.PPG = window.PPG || {};

(function () {
  const TYPE_LABEL = {
    CREDIT_CARD: 'Số thẻ',
    NATIONAL_ID: 'CCCD/CMND',
    PHONE: 'Số điện thoại',
    EMAIL: 'Email',
    API_KEY: 'API key',
    PERSON: 'Tên người',
    ORGANIZATION: 'Tổ chức',
    LOCATION: 'Địa danh',
    CUSTOM: 'Từ điển tuỳ chỉnh'
  };

  function maskPreview(text) {
    if (text.length <= 4) return '•'.repeat(text.length);
    return text.slice(0, 2) + '•'.repeat(Math.max(text.length - 4, 1)) + text.slice(-2);
  }

  const STYLE = `
    :host { all: initial; }
    .ppg-overlay {
      position: fixed; inset: 0; background: rgba(15, 23, 42, 0.55);
      z-index: 2147483647; display: flex; align-items: center; justify-content: center;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    }
    .ppg-modal {
      background: #ffffff; border-radius: 12px; width: min(480px, 92vw);
      max-height: 80vh; display: flex; flex-direction: column;
      box-shadow: 0 20px 60px rgba(0,0,0,0.35);
    }
    .ppg-header { padding: 16px 20px; border-bottom: 1px solid #e5e7eb; }
    .ppg-header h2 { margin: 0; font-size: 16px; color: #0f172a; }
    .ppg-header p { margin: 4px 0 0; font-size: 13px; color: #64748b; }
    .ppg-list { overflow-y: auto; padding: 8px 20px; flex: 1; }
    .ppg-item {
      display: flex; align-items: flex-start; gap: 10px; padding: 10px 0;
      border-bottom: 1px solid #f1f5f9;
    }
    .ppg-item input { margin-top: 3px; width: 16px; height: 16px; flex-shrink: 0; }
    .ppg-item-text { flex: 1; }
    .ppg-badge {
      display: inline-block; font-size: 11px; font-weight: 600; padding: 2px 8px;
      border-radius: 999px; background: #eff6ff; color: #2563eb; margin-bottom: 4px;
    }
    .ppg-value { font-family: 'SFMono-Regular', Consolas, monospace; font-size: 13px; color: #0f172a; }
    .ppg-footer {
      padding: 14px 20px; border-top: 1px solid #e5e7eb; display: flex;
      justify-content: flex-end; gap: 10px;
    }
    button { border: none; border-radius: 8px; padding: 9px 16px; font-size: 14px; cursor: pointer; }
    .ppg-btn-cancel { background: #f1f5f9; color: #334155; }
    .ppg-btn-cancel:hover { background: #e2e8f0; }
    .ppg-btn-confirm { background: #2563eb; color: white; font-weight: 600; }
    .ppg-btn-confirm:hover { background: #1d4ed8; }
    .ppg-empty { padding: 24px 0; text-align: center; color: #64748b; font-size: 13px; }
  `;

  class ConfirmDialog {
    /**
     * @param {Array} detections
     * @returns {Promise<Array|null>} mảng UserDecision, hoặc null nếu người dùng huỷ
     */
    show(detections) {
      return new Promise((resolve) => {
        const host = document.createElement('div');
        host.id = 'ppg-confirm-dialog-host';
        document.documentElement.appendChild(host);
        const shadow = host.attachShadow({ mode: 'open' });

        const style = document.createElement('style');
        style.textContent = STYLE;
        shadow.appendChild(style);

        const overlay = document.createElement('div');
        overlay.className = 'ppg-overlay';

        const modal = document.createElement('div');
        modal.className = 'ppg-modal';

        const header = document.createElement('div');
        header.className = 'ppg-header';
        header.innerHTML = `<h2>Phát hiện dữ liệu nhạy cảm</h2><p>Bỏ chọn mục nào bạn muốn giữ nguyên, không che.</p>`;

        const list = document.createElement('div');
        list.className = 'ppg-list';

        if (!detections.length) {
          list.innerHTML = `<div class="ppg-empty">Không có mục nào.</div>`;
        }

        const checkboxes = [];
        detections.forEach((d, idx) => {
          const item = document.createElement('label');
          item.className = 'ppg-item';

          const checkbox = document.createElement('input');
          checkbox.type = 'checkbox';
          checkbox.checked = true;
          checkbox.dataset.index = String(idx);
          checkboxes.push(checkbox);

          const textWrap = document.createElement('div');
          textWrap.className = 'ppg-item-text';
          const badge = document.createElement('span');
          badge.className = 'ppg-badge';
          badge.textContent = TYPE_LABEL[d.type] || d.type;
          const value = document.createElement('div');
          value.className = 'ppg-value';
          value.textContent = maskPreview(d.text);

          textWrap.appendChild(badge);
          textWrap.appendChild(document.createElement('br'));
          textWrap.appendChild(value);

          item.appendChild(checkbox);
          item.appendChild(textWrap);
          list.appendChild(item);
        });

        const footer = document.createElement('div');
        footer.className = 'ppg-footer';

        const cancelBtn = document.createElement('button');
        cancelBtn.className = 'ppg-btn-cancel';
        cancelBtn.textContent = 'Hủy gửi';

        const confirmBtn = document.createElement('button');
        confirmBtn.className = 'ppg-btn-confirm';
        confirmBtn.textContent = detections.length ? 'Che & Gửi' : 'Gửi';

        footer.appendChild(cancelBtn);
        footer.appendChild(confirmBtn);

        modal.appendChild(header);
        modal.appendChild(list);
        modal.appendChild(footer);
        overlay.appendChild(modal);
        shadow.appendChild(overlay);

        const cleanup = () => host.remove();

        cancelBtn.addEventListener('click', () => {
          cleanup();
          resolve(null);
        });

        overlay.addEventListener('click', (e) => {
          if (e.target === overlay) {
            cleanup();
            resolve(null);
          }
        });

        confirmBtn.addEventListener('click', () => {
          const decisions = detections.map((d, idx) => ({
            ...d,
            action: checkboxes[idx].checked ? 'MASK' : 'KEEP'
          }));
          cleanup();
          resolve(decisions);
        });
      });
    }
  }

  PPG.ConfirmDialog = ConfirmDialog;
  PPG.confirmDialog = new ConfirmDialog();
})();
