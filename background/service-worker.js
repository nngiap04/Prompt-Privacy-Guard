// background/service-worker.js — SDS: SW chỉ cầu nối Offscreen NER
importScripts('../config/log-service.js');

const DEFAULT_CONFIG = {
  version: '0.3.0',
  enabled: true,
  region: 'VN',
  rules: {
    creditCard: true,
    nationalId: true,
    phone: true,
    email: true,
    apiKey: true
  },
  nerEnabled: true,
  nerUseMl: true,
  nerThreshold: 0.5,
  maxPromptLength: 4000,
  customLexicon: [],
  disabledSites: [],
  logRetentionDays: 30
};

const OFFSCREEN_URL = chrome.runtime.getURL('offscreen/ner-offscreen.html');
let creatingOffscreen = null;
let nerReady = false;

chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === 'install') {
    await chrome.storage.local.set({ config: DEFAULT_CONFIG });
  }
});

async function ensureOffscreen() {
  const existingContexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [OFFSCREEN_URL]
  });

  if (existingContexts.length > 0) return;

  if (creatingOffscreen) {
    await creatingOffscreen;
    return;
  }

  creatingOffscreen = chrome.offscreen.createDocument({
    url: OFFSCREEN_URL,
    reasons: ['WORKERS'],
    justification: 'Chạy mô hình AI NER tiếng Việt cục bộ'
  });

  try {
    await creatingOffscreen;
    console.log('[PPG] Đã tạo Offscreen Document thành công!');
  } catch (error) {
    console.error('[PPG] Lỗi tạo Offscreen Document:', error);
  } finally {
    creatingOffscreen = null;
  }
}

async function forwardToOffscreen(message) {
  await ensureOffscreen();
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ ...message, target: 'offscreen' }, (response) => {
      if (chrome.runtime.lastError) {
        console.error('[PPG] Lỗi gửi tới Offscreen:', chrome.runtime.lastError.message);
        resolve({ ok: false, error: chrome.runtime.lastError.message, fallback: true });
        return;
      }
      resolve(response || { ok: false, error: 'Empty response', fallback: true });
    });
  });
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.target === 'offscreen') return;

  // Bổ sung lắng nghe lệnh WARMUP riêng biệt
  if (msg.type === 'PPG_LOG_RECORD_BATCH') {
    (async () => {
      try {
        await PPG.logService.recordBatch(msg.entries || []);
        sendResponse({ ok: true });
      } catch (err) {
        sendResponse({ ok: false, error: String(err?.message || err) });
      }
    })();
    return true;
  }

  if (msg.type === 'PPG_NER_WARMUP') {
    (async () => {
      try {
        const warmupRes = await forwardToOffscreen({ type: 'PPG_NER_WARMUP' });
        nerReady = !!(warmupRes && warmupRes.ok && warmupRes.ready);
        sendResponse(warmupRes);
      } catch (err) {
        sendResponse({ ok: false, error: String(err) });
      }
    })();
    return true;
  }

  if (msg.type === 'PPG_NER_INFER') {
    (async () => {
      try {
        if (!nerReady) {
            console.log('[PPG] Đang Warm-up mô hình ONNX...');
            const warmupRes = await forwardToOffscreen({ type: 'PPG_NER_WARMUP' });
            nerReady = !!(warmupRes && warmupRes.ok && warmupRes.ready);
            console.log('[PPG] Warm-up trạng thái:', nerReady);
        }

        const result = await forwardToOffscreen({
          type: 'PPG_NER_INFER',
          text: msg.text,
          threshold: msg.threshold
        });
        sendResponse(result);
      } catch (err) {
        console.error("[PPG] Lỗi quét AI Lớp 2:", err);
        sendResponse({ ok: false, error: String(err?.message || err), fallback: true });
      }
    })();
    return true;
  }
});