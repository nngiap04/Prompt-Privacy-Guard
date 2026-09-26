// offscreen/ner-offscreen.js — Lớp 2 ML (SDS §5.4): Transformers.js + Electra ONNX
import { pipeline, env } from '../vendor/transformers.min.js';

const LABEL_MAP = {
  PERSON: 'PERSON',
  PER: 'PERSON',
  ORGANIZATION: 'ORGANIZATION',
  ORG: 'ORGANIZATION',
  LOCATION: 'LOCATION',
  LOC: 'LOCATION'
};

// Cache trình duyệt đã có thể bật lại an toàn sau khi bỏ cache-shim.js —
// giúp lần load thứ 2 trở đi nhanh hơn nhiều (không phải tải lại model).
env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = chrome.runtime.getURL('/');

if (env.backends?.onnx?.wasm) {
  env.backends.onnx.wasm.numThreads = 1;
  env.backends.onnx.wasm.proxy = false;
  env.backends.onnx.wasm.wasmPaths = chrome.runtime.getURL('vendor/');
}

let detectorPromise = null;
let loadError = null;

function makeId() {
  return crypto.randomUUID ? crypto.randomUUID() : String(Math.random());
}

async function getDetector() {
  if (loadError) throw loadError;
  if (!detectorPromise) {
    detectorPromise = pipeline('token-classification', 'ner-electra-onnx', {
      quantized: true
    }).catch((err) => {
      loadError = err;
      detectorPromise = null;
      console.error('[PPG NER] Model load thất bại:', err?.message || err);
      throw err;
    });
  }
  return detectorPromise;
}

// Hàm mới: Tự gộp B- / I- / ##subword và định vị index trong text gốc
function mapAndLocateEntities(rawTokens, originalText, threshold) {
  const entities = [];
  let currentEntity = null;

  for (const e of rawTokens || []) {
    const label = e.entity_group || e.entity || '';
    const score = typeof e.score === 'number' ? e.score : 0;
    const word = e.word || '';

    const cleanWord = word.replace(/^##/, '');
    const isSubword = word.startsWith('##');

    if (label.startsWith('B-')) {
      if (currentEntity) entities.push(currentEntity);
      currentEntity = {
        type: label.replace(/^B-/, ''),
        text: cleanWord,
        score: score,
        count: 1
      };
    } else if (label.startsWith('I-') && currentEntity && label.endsWith(currentEntity.type)) {
      currentEntity.text += isSubword ? cleanWord : ' ' + cleanWord;
      currentEntity.score += score; 
      currentEntity.count += 1;
    } else if (label === 'O') {
      if (currentEntity) {
        entities.push(currentEntity);
        currentEntity = null;
      }
    } else if (label) {
      if (currentEntity) entities.push(currentEntity);
      currentEntity = {
        type: label.replace(/^[BI]-/, ''),
        text: cleanWord,
        score: score,
        count: 1
      };
    }
  }
  if (currentEntity) entities.push(currentEntity);

  const out = [];
  let searchOffset = 0; 

  for (const ent of entities) {
    const avgScore = ent.score / ent.count;
    if (avgScore < threshold) continue;

    const mappedType = LABEL_MAP[ent.type.toUpperCase()] || LABEL_MAP[ent.type];
    if (!mappedType) continue;

    const textLower = originalText.toLowerCase();
    const entTextLower = ent.text.toLowerCase();
    let start = textLower.indexOf(entTextLower, searchOffset);

    // Xử lý lệch khoảng trắng
    if (start === -1) {
      const collapsedEnt = entTextLower.replace(/\s+/g, '');
      const collapsedText = textLower.replace(/\s+/g, '');
      if (collapsedText.indexOf(collapsedEnt) === -1) continue; 
    }

    if (start !== -1) {
      const end = start + ent.text.length;
      out.push({
        id: makeId(),
        type: mappedType,
        text: originalText.substring(start, end),
        start: start,
        end: end,
        layer: 2,
        score: avgScore,
        source: 'onnx'
      });
      searchOffset = end; 
    }
  }
  return out;
}

async function infer(text, threshold) {
  const detector = await getDetector();
  const raw = await detector(text);
  return mapAndLocateEntities(raw, text, threshold);
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.target !== 'offscreen') return;

  if (msg.type === 'PPG_NER_INFER') {
    infer(msg.text || '', msg.threshold ?? 0.5)
      .then((detections) => sendResponse({ ok: true, detections, ready: true }))
      .catch((err) => {
        console.error('[PPG NER] Lỗi suy luận:', err);
        sendResponse({ ok: false, error: String(err?.message || err), fallback: true });
      });
    return true;
  }

  if (msg.type === 'PPG_NER_WARMUP') {
    getDetector()
      .then(() => sendResponse({ ok: true, ready: true }))
      .catch((err) => sendResponse({ ok: false, error: String(err?.message || err), fallback: true }));
    return true;
  }
});