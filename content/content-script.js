// content/content-script.js — SDS §5.1: chặn gửi → phát hiện → hộp thoại → che → gửi
(function main() {
  try {
    const hostname = location.hostname;
    const adapter = PPG.getAdapter(hostname);
    const orchestrator = new PPG.Orchestrator();
    const mappingStore = new PPG.MappingStore();
    const maskingService = new PPG.MaskingService();
    const responseWatcher = new PPG.ResponseWatcher(mappingStore);

    function attachResponseWatcherWhenReady() {
      if (!document.body) return;
      const container = adapter.getResponseContainer();
      if (container && container !== document.body) {
        responseWatcher.watch(container);
        return;
      }
      responseWatcher.watch(document.body);
    }

    if (document.body) attachResponseWatcherWhenReady();
    else document.addEventListener('DOMContentLoaded', attachResponseWatcherWhenReady, { once: true });

    // Làm nóng Lớp 2 ngay khi trang load, để offscreen document + model ONNX
    // đã sẵn sàng từ trước, thay vì đợi tới lúc người dùng bấm Gửi mới bắt đầu
    // tải (dễ dính race-condition / timeout do service worker MV3 có thể vừa
    // mới khởi động lại và nerReady đã bị reset về false).
    PPG.configService.get().then((cfg) => {
      if (cfg.enabled && cfg.nerEnabled !== false && cfg.nerUseMl !== false) {
        orchestrator.nerEngine.warmup();
      }
    });

    adapter.interceptSend(async () => {
      try {
        const currentConfig = await PPG.configService.get();
        if (!currentConfig.enabled || currentConfig.disabledSites.includes(hostname)) return true;

        const text = adapter.readInput();
        if (!text || !text.trim()) return true;

        const startTime = performance.now();

        // Gọi bất đồng bộ (await scan) để Orchestrator có thời gian chờ AI xử lý
        const detections = await orchestrator.scan(text, currentConfig);
        console.log("🔍 Chi tiết phát hiện:", detections);
        if (!detections || !detections.length) return true;

        const decisions = await PPG.confirmDialog.show(detections);
        if (decisions === null) return false;

        const maskedText = maskingService.applyMasks(text, decisions, mappingStore);
        adapter.writeInput(maskedText);

        const durationMs = Math.round(performance.now() - startTime);
        // Gửi qua service worker để ghi log đúng origin extension — ghi trực tiếp
        // từ content script sẽ lưu vào IndexedDB của origin TRANG WEB (vd:
        // gemini.google.com), khác hẳn origin extension mà Options page đọc,
        // khiến nhật ký "biến mất" khi xem lại từ Settings.
        chrome.runtime.sendMessage({
          type: 'PPG_LOG_RECORD_BATCH',
          entries: decisions.map((d) => ({
            domain: hostname,
            type: d.type,
            layer: d.layer,
            decision: d.action,
            durationMs
          }))
        }).catch(() => {
          // Không chặn luồng chính nếu service worker tạm thời không phản hồi
        });

        setTimeout(attachResponseWatcherWhenReady, 500);
        return true;
      } catch (err) {
        console.error('[PPG] Lỗi intercept:', err);
        return true;
      }
    });

    PPG.configService.get().then((config) => {
      if (!config.enabled || config.disabledSites.includes(hostname)) {
        console.log('[Prompt Privacy Guard] Đang tắt trên trang này.');
        return;
      }
      console.log('[Prompt Privacy Guard] Đã kích hoạt trên', hostname);
    });
  } catch (err) {
    console.error('[Prompt Privacy Guard] Không khởi chạy được:', err);
  }
})();