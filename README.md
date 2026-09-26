# Prompt Privacy Guard

Chrome Extension (Manifest V3) phát hiện và che dữ liệu nhạy cảm (CCCD, số thẻ, số điện thoại,
email, API key, **tên người / tổ chức / địa danh**, từ điển tuỳ chỉnh) trong prompt trước khi gửi
cho ChatGPT / Claude / Gemini, rồi tự động khôi phục giá trị gốc trong phần hiển thị của câu trả lời.

**Nhóm thực hiện:** Nguyễn Nguyên Giáp, Dương Minh Hoàng, Nông Đức Kiệt
**Giảng viên hướng dẫn:** Ts. Nguyễn Trọng Phúc
**Tài liệu thiết kế:** xem `SDS_Nhom09.pdf` trong repo để biết kiến trúc chi tiết.

## Yêu cầu hệ thống

- Trình duyệt nhân Chromium (Chrome, Edge, Brave, Opera) hỗ trợ đầy đủ Manifest V3 và
  Offscreen Documents API — khuyến nghị Chrome bản mới nhất.
- Python 3 (chỉ để chạy `http.server` khi test độc lập ở mục 2 và 4 bên dưới; không cần
  cho việc cài đặt/sử dụng extension thật).

Không cần bước build — nạp thẳng thư mục này vào Chrome ở dạng **Load unpacked**.

## 1. Cài đặt extension

1. Mở `chrome://extensions`.
2. Bật **Developer mode** (góc trên bên phải).
3. Chọn **Load unpacked**, trỏ vào thư mục `ppg/` (thư mục chứa `manifest.json`).
4. Extension xuất hiện trên thanh công cụ. Bấm icon để bật/tắt nhanh; mở **Options** để chỉnh Lớp 1/2/3.

> Lần đầu bật Lớp 2 ONNX, Chrome sẽ nạp `ner-electra-onnx/onnx/model_quantized.onnx` (~134MB) vào
> Offscreen Document — có thể mất vài giây đến ~1 phút tuỳ máy. Các lần sau nhanh hơn nhờ cache.

## 2. Test nhanh không cần tài khoản LLM (khuyến nghị)

```bash
cd ppg/test
python -m http.server 8000
```

Mở `http://localhost:8000/demo.html`. Dán thử:

```
CCCD của tôi là 001199012345, gọi 0987654321 hoặc email a@gmail.com.
Anh Nguyễn Văn Trung ở Hà Nội làm việc tại Tập đoàn Viettel.
Thẻ của tôi là 4111 1111 1111 1111.
```

Bấm **Gửi** → hộp thoại liệt kê từng mục (PERSON / ORGANIZATION / LOCATION / CCCD / …).
Bỏ chọn mục muốn giữ nguyên, còn lại bấm **Che & Gửi**. Khung phản hồi hiện token
`⟦TYPE_n⟧` rồi `ResponseWatcher` khôi phục lại giá trị thật.

> Extension chỉ chạy trên `http://` / `https://`, không chạy trên `file://`.

## 3. Test trên các mô hình LLM thật

| Trang | Adapter | Ghi chú |
|-------|---------|---------|
| [ChatGPT](https://chatgpt.com) | `ChatGptAdapter` | Ổn định nhất để demo |
| [Claude](https://claude.ai) | `ClaudeAdapter` | Selector có thể lệch nếu Anthropic đổi UI |
| [Gemini](https://gemini.google.com) | `GenericAdapter` | Dùng adapter dự phòng |

**Các bước:**

1. Đảm bảo extension **đã bật** (popup) và domain không nằm trong “Trang bị tắt bảo vệ”.
2. Mở trang chat → F12 → Console, tìm dòng `[Prompt Privacy Guard] Đã kích hoạt trên ...`.
3. Gõ prompt có dữ liệu nhạy cảm (ví dụ như mục 2) → Enter hoặc nút Gửi.
4. Hộp thoại PPG hiện trước khi tin nhắn được gửi — chọn mục cần che → **Che & Gửi**.
5. Kiểm tra ô nhập (hoặc “AI đã nhận”) đã thay bằng `⟦PERSON_1⟧`, `⟦LOCATION_1⟧`, …
6. Khi model trả lời có nhắc lại token, phần hiển thị sẽ được khôi phục tên/địa danh gốc.

**Nếu hộp thoại không hiện trên trang thật:** mở DevTools → kiểm tra selector trong
`content/site-adapters.js` (các trang AI hay đổi DOM). `GenericAdapter` là phương án dự phòng.

## 4. Kiểm tra riêng mô hình NER (demo standalone)

```bash
cd ppg/ner-electra-onnx
python -m http.server 8081
```

Mở `http://localhost:8081/index.html` → **Phân tích**. Cần có file
`onnx/model_quantized.onnx` (đã có trong repo của nhóm).

## 5. Cấu trúc dự án

```
ppg/
├─ manifest.json
├─ background/service-worker.js       # cài đặt cấu hình + cầu nối Offscreen NER
├─ offscreen/
│  ├─ ner-offscreen.html
│  └─ ner-offscreen.js                # Transformers.js + Electra ONNX
├─ vendor/                            # transformers.min.js + ort-wasm*.wasm
├─ ner-electra-onnx/                  # tokenizer + config + onnx/model_quantized.onnx
├─ config/
├─ detection/
│  ├─ rule-engine.js                  # Lớp 1: regex PII
│  ├─ ner-engine.js                   # Lớp 2: ONNX (qua SW) + heuristic dự phòng
│  ├─ lexicon-engine.js               # Lớp 3: từ điển tuỳ chỉnh
│  └─ orchestrator.js
├─ masking/  response/  ui/  content/
├─ options/  popup/
└─ test/demo.html
```

## 6. Cấu hình (Options)

- Bật/tắt từng luật Lớp 1 (thẻ, CCCD, SĐT, email, API key).
- Lớp 2: bật NER; bật/tắt **Dùng mô hình ONNX**; ngưỡng tin cậy; giới hạn độ dài prompt.
- Lớp 3: từ điển tuỳ chỉnh (mỗi dòng một cụm từ).
- Danh sách domain tắt bảo vệ; xem/xoá nhật ký (chỉ metadata).

## 7. Thẻ định danh Lớp 2

| Loại | Token ví dụ | Nguồn |
|------|-------------|--------|
| PERSON | `⟦PERSON_1⟧` | Electra `B/I-PERSON` hoặc họ Việt / Title Case |
| ORGANIZATION | `⟦ORGANIZATION_1⟧` | Electra `B/I-ORGANIZATION` hoặc hậu tố Công ty/Corp/… |
| LOCATION | `⟦LOCATION_1⟧` | Electra `B/I-LOCATION` hoặc tỉnh/thành VN + mẫu “tỉnh/quận/…” |

## 8. Giới hạn đã biết

- Lần nạp mô hình đầu tiên khá nặng (~134MB ONNX + WASM); nếu Offscreen lỗi, Lớp 2 tự
  chuyển heuristic (vẫn có PERSON/ORG/LOCATION).
- Selector DOM ChatGPT/Claude/Gemini cần bảo trì khi UI đổi.
- `MappingStore` chỉ tồn tại trong phiên tab (không lưu dữ liệu gốc lâu dài).

## 9. Tài liệu tham khảo

- [Chrome Extensions – Manifest V3](https://developer.chrome.com/docs/extensions/)
- [Chrome Extensions – Offscreen Documents API](https://developer.chrome.com/docs/extensions/reference/api/offscreen)
- [Transformers.js](https://huggingface.co/docs/transformers.js)
- [libphonenumber (Google)](https://github.com/google/libphonenumber)
- Mô hình NER: [NlpHUST/ner-vietnamese-electra-base](https://huggingface.co/NlpHUST/ner-vietnamese-electra-base)

## Giấy phép

Dự án phục vụ mục đích học tập trong khuôn khổ môn học, chưa phát hành công khai dưới giấy phép
mã nguồn mở cụ thể.
