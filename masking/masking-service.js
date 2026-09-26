// masking/masking-service.js
window.PPG = window.PPG || {};

(function () {
  class MaskingService {
    applyMasks(text, decisions, store) {
      const toMask = decisions.filter((d) => d.action === 'MASK');
      
      // Nhịp 1: Sắp xếp xuôi (từ đầu đến cuối) để "phát số thứ tự" tự nhiên
      toMask.sort((a, b) => a.start - b.start);
      for (const d of toMask) {
        // Sinh token và lưu tạm vào object để dùng sau
        d.token = store.getOrCreateToken(d.text, d.type);
      }

      // Nhịp 2: Sắp xếp ngược (từ cuối lên đầu) để cắt dán chuỗi không bị trượt index
      toMask.sort((a, b) => b.start - a.start);

      let result = text;
      
      for (const d of toMask) {
        // Ưu tiên thay thế bằng tọa độ nếu có
        if (typeof d.start === 'number' && typeof d.end === 'number' && d.start >= 0) {
          result = result.substring(0, d.start) + d.token + result.substring(d.end);
        } else {
          // Dự phòng bằng Regex cho các từ không có tọa độ rõ ràng
          const escapeRegExp = (string) => string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const regex = new RegExp(escapeRegExp(d.text), 'g');
          result = result.replace(regex, d.token);
        }
      }
      return result;
    }
  }
  PPG.MaskingService = MaskingService;
})();