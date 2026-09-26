// detection/heuristic-ner-engine.js — SDS §5.4: Phương án dự phòng (bắt buộc thiết kế
// từ đầu) khi Lớp 2 ML (Electra ONNX qua Offscreen) không chạy được. Engine này chạy
// ĐỒNG BỘ ngay trong content script, không cần WASM/offscreen, độ phủ thấp hơn model
// thật nhưng đảm bảo sản phẩm luôn có Lớp 2 ở dạng tối thiểu.
//
// CHỈ ĐƯỢC GỌI KHI orchestrator.js xác định Lớp 2 ML thất bại — đây là dự phòng,
// không thay thế NerEngine (ONNX) khi ONNX vẫn hoạt động bình thường.
window.PPG = window.PPG || {};

(function () {
  // Họ phổ biến của người Việt — đúng danh sách nêu trong SDS §5.4.
  const SURNAMES = [
    'Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ',
    'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý'
  ];

  // Từ chỉ dẫn ngữ cảnh đứng trước tên người — đúng danh sách nêu trong SDS §5.4.
  const PERSON_CONTEXT_WORDS = ['anh', 'chị', 'ông', 'bà', 'kính gửi', 'khách hàng'];

  // Từ chỉ dẫn tổ chức — bổ sung thêm (SDS không liệt kê chi tiết cho ORGANIZATION),
  // dùng để suy ra tên tổ chức đứng ngay sau các từ này.
  const ORG_INDICATOR_WORDS = [
    'công ty', 'tập đoàn', 'ngân hàng', 'trường', 'bệnh viện', 'sở', 'bộ',
    'tổng công ty', 'trung tâm', 'viện', 'cục', 'tổ chức', 'hợp tác xã'
  ];

  // 63 tỉnh/thành Việt Nam — dùng để suy ra LOCATION bằng khớp trực tiếp.
  const VN_LOCATIONS = [
    'Hà Nội', 'Hồ Chí Minh', 'Hải Phòng', 'Đà Nẵng', 'Cần Thơ',
    'An Giang', 'Bà Rịa - Vũng Tàu', 'Bắc Giang', 'Bắc Kạn', 'Bạc Liêu',
    'Bắc Ninh', 'Bến Tre', 'Bình Định', 'Bình Dương', 'Bình Phước',
    'Bình Thuận', 'Cà Mau', 'Cao Bằng', 'Đắk Lắk', 'Đắk Nông',
    'Điện Biên', 'Đồng Nai', 'Đồng Tháp', 'Gia Lai', 'Hà Giang',
    'Hà Nam', 'Hà Tĩnh', 'Hải Dương', 'Hậu Giang', 'Hòa Bình',
    'Hưng Yên', 'Khánh Hòa', 'Kiên Giang', 'Kon Tum', 'Lai Châu',
    'Lâm Đồng', 'Lạng Sơn', 'Lào Cai', 'Long An', 'Nam Định',
    'Nghệ An', 'Ninh Bình', 'Ninh Thuận', 'Phú Thọ', 'Phú Yên',
    'Quảng Bình', 'Quảng Nam', 'Quảng Ngãi', 'Quảng Ninh', 'Quảng Trị',
    'Sóc Trăng', 'Sơn La', 'Tây Ninh', 'Thái Bình', 'Thái Nguyên',
    'Thanh Hóa', 'Thừa Thiên Huế', 'Tiền Giang', 'Trà Vinh', 'Tuyên Quang',
    'Vĩnh Long', 'Vĩnh Phúc', 'Yên Bái'
  ];

  // Một "từ viết hoa" kiểu tiếng Việt: chữ cái đầu viết hoa, theo sau là chữ thường
  // (dùng \p{Lu}/\p{Ll} — Unicode property escape — để nhận đúng cả chữ có dấu).
  const CAP_WORD = '[\\p{Lu}][\\p{Ll}]*';

  function escapeRegExp(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  // Chuyển 1 cụm từ (có thể nhiều tiếng, ví dụ "kính gửi") thành pattern cho phép
  // khoảng trắng linh hoạt giữa các tiếng.
  function wordToPattern(w) {
    return escapeRegExp(w).replace(/ /g, '\\s+');
  }

  function makeId() {
    return crypto.randomUUID ? crypto.randomUUID() : String(Math.random());
  }

  function makeDetection(type, text, start, score) {
    return {
      id: makeId(),
      type,
      text,
      start,
      end: start + text.length,
      layer: 2,
      score,
      source: 'heuristic'
    };
  }

  class HeuristicNerEngine {
    constructor() {
      // "Nguyễn Văn Trung", "Trần Thị Hoa"... — họ đã biết + 1-3 từ viết hoa theo sau.
      const surnamePattern = SURNAMES.map(escapeRegExp).join('|');
      this._surnameNameRegex = new RegExp(
        `\\b(?:${surnamePattern})(?:\\s+${CAP_WORD}){1,3}`,
        'gu'
      );

      // "anh Trung", "kính gửi ông An"... — từ chỉ dẫn + 1-3 từ viết hoa theo sau.
      const contextPattern = PERSON_CONTEXT_WORDS.map(wordToPattern).join('|');
      this._contextNameRegex = new RegExp(
        `\\b(?:${contextPattern})\\s+(${CAP_WORD}(?:\\s+${CAP_WORD}){0,2})`,
        'giu'
      );

      // "Công ty ABC", "Tập đoàn Viettel"... — từ chỉ dẫn tổ chức + tên theo sau.
      // Từ đầu tiên sau chỉ dẫn bắt buộc viết hoa; các từ tiếp theo cho phép lỏng hơn
      // (chữ/số) để bắt được cả "TNHH", "Cổ phần", tên viết tắt...
      const orgPattern = ORG_INDICATOR_WORDS.map(wordToPattern).join('|');
      this._orgRegex = new RegExp(
        `\\b(?:${orgPattern})\\s+[\\p{Lu}][\\p{L}0-9]*(?:\\s+[\\p{L}0-9]+){0,4}`,
        'giu'
      );

      // Khớp trực tiếp theo danh sách 63 tỉnh/thành.
      const locPattern = VN_LOCATIONS.map(escapeRegExp).join('|');
      this._locationRegex = new RegExp(`\\b(?:${locPattern})\\b`, 'gu');
    }

    /**
     * Quét đồng bộ. Trả về mảng detection cùng định dạng với NerEngine (ONNX)
     * để Orchestrator có thể dùng thay thế trực tiếp, không cần biết bên trong
     * là ML hay heuristic.
     */
    scan(text, config) {
      if (!text || !text.trim()) return [];

      const out = [];
      this._scanPersonsBySurname(text, out);
      this._scanPersonsByContext(text, out);
      this._scanOrganizations(text, out);
      this._scanLocations(text, out);

      return this._removeOverlaps(out);
    }

    _scanPersonsBySurname(text, out) {
      this._surnameNameRegex.lastIndex = 0;
      let m;
      while ((m = this._surnameNameRegex.exec(text)) !== null) {
        out.push(makeDetection('PERSON', m[0], m.index, 0.6));
      }
    }

    _scanPersonsByContext(text, out) {
      this._contextNameRegex.lastIndex = 0;
      let m;
      while ((m = this._contextNameRegex.exec(text)) !== null) {
        const name = m[1];
        const start = m.index + m[0].lastIndexOf(name);
        out.push(makeDetection('PERSON', name, start, 0.5));
      }
    }

    _scanOrganizations(text, out) {
      this._orgRegex.lastIndex = 0;
      let m;
      while ((m = this._orgRegex.exec(text)) !== null) {
        out.push(makeDetection('ORGANIZATION', m[0], m.index, 0.5));
      }
    }

    _scanLocations(text, out) {
      this._locationRegex.lastIndex = 0;
      let m;
      while ((m = this._locationRegex.exec(text)) !== null) {
        out.push(makeDetection('LOCATION', m[0], m.index, 0.7));
      }
    }

    // Giống hệt logic loại trùng lấn ở Orchestrator/NerEngine — ưu tiên score cao hơn.
    _removeOverlaps(detections) {
      const sorted = [...detections].sort((a, b) => (b.score || 0) - (a.score || 0) || a.start - b.start);
      const kept = [];
      for (const d of sorted) {
        const overlaps = kept.some((k) => d.start < k.end && d.end > k.start);
        if (!overlaps) kept.push(d);
      }
      return kept.sort((a, b) => a.start - b.start);
    }
  }

  PPG.HeuristicNerEngine = HeuristicNerEngine;
})();