from onnxruntime.quantization import quantize_dynamic, QuantType
import os

# Đường dẫn file gốc và file đầu ra (đảm bảo file model.onnx đang nằm trong thư mục con 'onnx/')
model_input = "onnx/model.onnx"
model_output = "onnx/model_quantized.onnx"

print(f"Bắt đầu nén file: {model_input}")
print("Quá trình này mất khoảng vài chục giây...")

# Thực hiện lượng tử hóa động (Dynamic Quantization) xuống chuẩn int8
quantize_dynamic(
    model_input=model_input,
    model_output=model_output,
    weight_type=QuantType.QInt8
)

print(f"✅ Đã xong! File mới được tạo tại: {model_output}")
print(f"Dung lượng file gốc: {os.path.getsize(model_input) / (1024*1024):.2f} MB")
print(f"Dung lượng file sau khi nén: {os.path.getsize(model_output) / (1024*1024):.2f} MB")