// detection/ner-engine.js — Lớp 2: NER qua Electra ONNX (Client)
window.PPG = window.PPG || {};

(function () {
  function dedupeBySpan(results) {
    if (!results || !results.length) return [];
    const byKey = new Map();
    
    for (const d of results) {
      const key = d.start + ':' + d.end + ':' + d.type;
      const existing = byKey.get(key);
      if (!existing || d.score > existing.score) byKey.set(key, d);
    }
    
    const sorted = [...byKey.values()].sort((a, b) => b.score - a.score || a.start - b.start);
    const kept = [];
    
    for (const d of sorted) {
      const overlaps = kept.some((k) => d.start < k.end && d.end > k.start);
      if (!overlaps) kept.push(d);
    }
    return kept.sort((a, b) => a.start - b.start);
  }

  class NerEngine {
    async scan(text, config) {
      if (!text || !text.trim()) return [];
      if (config?.nerEnabled === false || config?.nerUseMl === false) return [];
      // Prompt quá dài: chủ động bỏ qua Lớp 2 theo cấu hình — đây là hành vi có
      // chủ đích (NFR §3.2), KHÔNG phải lỗi, nên không throw để kích hoạt fallback.
      if (config?.maxPromptLength && text.length > config.maxPromptLength) return [];
      if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
        throw new Error('Chrome runtime không khả dụng');
      }

      const response = await chrome.runtime.sendMessage({
        type: 'PPG_NER_INFER',
        text: text,
        threshold: config?.nerThreshold ?? 0.5
      });

      if (response?.ok && Array.isArray(response.detections)) {
        return dedupeBySpan(response.detections);
      }

      // response không hợp lệ hoặc ok:false => lỗi thật, ném ra để Orchestrator
      // bắt được và chuyển sang heuristic dự phòng (SDS §5.4).
      throw new Error(response?.error || 'Phản hồi không hợp lệ từ Lớp 2');
    }

    async warmup() {
      if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
      try {
        await chrome.runtime.sendMessage({ type: 'PPG_NER_WARMUP' });
      } catch (err) {
        // Bỏ qua lỗi ngầm nếu service worker chưa sẵn sàng
      }
    }
  }

  PPG.NerEngine = NerEngine;
})();