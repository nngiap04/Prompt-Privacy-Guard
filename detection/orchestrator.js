// detection/orchestrator.js — SDS: Điều phối Lớp 1, Lớp 3 và Lớp 2 ONNX
window.PPG = window.PPG || {};

(function () {
  class Orchestrator {
    constructor() {
      this.ruleEngine = new PPG.RuleEngine();
      this.lexiconEngine = new PPG.LexiconEngine();
      this.nerEngine = new PPG.NerEngine();
      this.heuristicNerEngine = new PPG.HeuristicNerEngine();
    }

    /**
     * Quét đồng bộ (chỉ dùng cho Lớp 1 và Lớp 3 để phản hồi tức thì)
     */
    scanImmediate(text, config) {
      const layer1 = this.ruleEngine.scan(text, config);
      const layer3 = this.lexiconEngine.scan(text, config);
      return this._removeOverlaps([...layer1, ...layer3]).sort((a, b) => a.start - b.start);
    }

    /**
     * Quét bất đồng bộ đầy đủ: Kết hợp Lớp 1, Lớp 3 và Lớp 2 (AI ONNX,
     * hoặc heuristic dự phòng theo SDS §5.4 nếu ONNX lỗi).
     */
    async scan(text, config) {
      // 1. Lấy kết quả tức thì từ Lớp 1 và Lớp 3
      const immediate = this.scanImmediate(text, config);

      if (config?.nerEnabled === false || config?.nerUseMl === false) {
        return immediate;
      }

      try {
        // 2. Gọi trực tiếp Lớp 2 (AI ONNX qua Offscreen)
        const mlDetections = await this.nerEngine.scan(text, config);

        // ML trả lời thành công (dù có tìm thấy gì hay không) — dùng kết quả này,
        // KHÔNG chạy heuristic dự phòng, vì ONNX vẫn đang hoạt động bình thường.
        const combined = [...immediate, ...mlDetections];
        return this._removeOverlaps(combined).sort((a, b) => a.start - b.start);
      } catch (err) {
        // 3. Lớp 2 ML thất bại thật sự (offscreen lỗi, mất kết nối, model không
        // tải được...) — chuyển sang phương án dự phòng SDS §5.4: heuristic nhẹ,
        // chạy đồng bộ ngay trong content script, đảm bảo sản phẩm luôn có Lớp 2.
        console.warn('[PPG Orchestrator] Lớp 2 AI lỗi, dùng heuristic dự phòng (SDS §5.4):', err);
        try {
          const heuristicDetections = this.heuristicNerEngine.scan(text, config);
          const combined = [...immediate, ...heuristicDetections];
          return this._removeOverlaps(combined).sort((a, b) => a.start - b.start);
        } catch (fallbackErr) {
          console.error('[PPG Orchestrator] Heuristic dự phòng cũng lỗi:', fallbackErr);
          return immediate;
        }
      }
    }

    _removeOverlaps(detections) {
      const kept = [];
      // Sắp xếp ưu tiên độ dài hoặc score nếu cần, ở đây giữ nguyên thứ tự xuất hiện
      const sorted = [...detections].sort((a, b) => (b.score || 0) - (a.score || 0) || a.start - b.start);
      for (const d of sorted) {
        const overlaps = kept.some((k) => d.start < k.end && d.end > k.start);
        if (!overlaps) kept.push(d);
      }
      return kept.sort((a, b) => a.start - b.start);
    }
  }

  PPG.Orchestrator = Orchestrator;
})();