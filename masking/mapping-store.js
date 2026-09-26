// masking/mapping-store.js — ánh xạ token <-> giá trị gốc
window.PPG = window.PPG || {};

(function () {
  class MappingStore {
    constructor() {
      this.tokenToOriginal = new Map();
      this.originalToToken = new Map();
      this.counters = new Map();
    }

    getOrCreateToken(original, type) {
      const origTrimmed = original.trim();

      // 1. Khớp chính xác tuyệt đối (Nhanh nhất)
      if (this.originalToToken.has(origTrimmed)) {
        return this.originalToToken.get(origTrimmed);
      }

      // 2. Khớp chuỗi con thông minh (Đồng tham chiếu - Co-reference)
      for (const [existingText, existingToken] of this.originalToToken.entries()) {
        // Chỉ gộp nếu chúng cùng loại thực thể (ví dụ: cùng là PERSON)
        if (existingToken.startsWith('[' + type + '_')) {
          const shortStr = origTrimmed.length < existingText.length ? origTrimmed : existingText;
          const longStr = origTrimmed.length < existingText.length ? existingText : origTrimmed;
          
          // Kiểm tra xem chuỗi ngắn có nằm trọn vẹn như một từ độc lập trong chuỗi dài không
          // Giúp tránh việc "An" bị nhận nhầm vào "Thanh"
          const escapeRegExp = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const regex = new RegExp('(^|\\s)' + escapeRegExp(shortStr) + '(\\s|$)', 'i');
          
          if (regex.test(longStr)) {
            // Chọn lưu chuỗi dài nhất để lúc AI trả lời, văn bản được khôi phục đầy đủ nhất
            this.tokenToOriginal.set(existingToken, longStr); 
            this.originalToToken.set(origTrimmed, existingToken);
            return existingToken;
          }
        }
      }

      // 3. Nếu là một thực thể hoàn toàn mới
      const next = (this.counters.get(type) || 0) + 1;
      this.counters.set(type, next);
      const token = '[' + type + '_' + next + ']';

      this.tokenToOriginal.set(token, origTrimmed);
      this.originalToToken.set(origTrimmed, token);
      return token;
    }

    resolve(token) {
      return this.tokenToOriginal.get(token);
    }

    allTokens() {
      return [...this.tokenToOriginal.keys()];
    }

    size() {
      return this.tokenToOriginal.size;
    }

    clear() {
      this.tokenToOriginal.clear();
      this.originalToToken.clear();
      this.counters.clear();
    }
  }

  PPG.MappingStore = MappingStore;
})();