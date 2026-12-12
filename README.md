# Sổ Thu Chi Gia Đình

Webapp quản lý thu chi cho cả nhà, giao diện tối ưu cho điện thoại (cài được như app – PWA).

## Tính năng

- **Tổng quan (dashboard)**: tổng tài sản, tỉ lệ tài sản (tiền mặt/TK, tiết kiệm, USD, vàng), giá **vàng nhẫn 9999** / vàng miếng SJC, **tỷ giá USD**, thu – chi – còn lại trong tháng, ngân sách tháng, **tiêu dùng cho việc gì là chính** (theo danh mục, có %), ai chi nhiều, biểu đồ thu chi 6 tháng.
- **Tiền của từng người, tách tiền mặt / tài khoản**: mỗi giao dịch chọn *Tiền mặt* hoặc *Chuyển khoản*; app tính số dư riêng của từng người (VD: Chồng: TM 2tr, TK 17tr; Vợ: TM 2,7tr, TK 6,5tr) và tổng cả nhà.
- **Chuyển tiền nội bộ**: chồng ghi "chuyển cho vợ 2tr" → chồng bị trừ, vợ được cộng đúng 2tr, không tính là thu/chi của gia đình. Chọn hình thức từng phía (VD: TK chồng → tiền mặt vợ). Cùng 1 người khác hình thức = rút tiền ATM / nộp tiền vào TK.
  - Tự khớp với tin ngân hàng: tin −2tr của chồng / +2tr của vợ (trong 3 ngày, cùng số tiền) sẽ được gắn vào giao dịch chuyển, **không bị ghi trùng** thành thu/chi. Nếu tin về trước thì khi ghi chuyển tiền app tự gộp tin đang chờ duyệt; hoặc mở tin chờ duyệt và đổi loại thành "Chuyển tiền".
- **Nhập giao dịch mọi lúc** từ mọi máy trong nhà: tiền vào, tiền ra, mua/bán vàng (theo chỉ, tự gợi ý giá), mua/bán USD, gửi/rút tiết kiệm. Mỗi giao dịch có **thời gian** (ngày giờ), người nhập, ghi chú.
- **Thông báo ngân hàng**:
  - *Tự động*: mỗi thiết bị có 1 địa chỉ webhook riêng. Dùng app chuyển tiếp (Android: MacroDroid/SMS Forwarder; iPhone: Phím tắt với SMS) để gửi nội dung tin nhắn biến động số dư → app tự đọc số tiền, thu/chi, thời gian, nội dung → vào mục **Chờ duyệt** để chọn danh mục.
  - *Thủ công*: nút **Dán tin nhắn ngân hàng** khi thêm giao dịch.
  - Đọc được mẫu tin của VCB, MB, VietinBank, BIDV, Techcombank, ACB… (bộ đọc dựa trên dấu +/- và từ khóa, không phụ thuộc từng ngân hàng). Tin không đọc được được giữ lại để xử lý tay.
- **Gia đình qua mã**: người tạo nhận mã 8 ký tự; ai nhập mã sẽ vào xem/nhập chung. **Quản lý thiết bị**: xem danh sách thiết bị và lần hoạt động cuối, gỡ thiết bị, cấp quyền quản trị, bật **duyệt thiết bị mới**, đổi mã.
- Tài sản: giá vốn trung bình vàng/USD, lãi/lỗ tạm tính, số dư ban đầu, giá nhập tay khi nguồn giá lỗi.
- Xuất CSV (mở bằng Excel), sao lưu JSON, chế độ tối, tự đồng bộ giữa các máy (15 giây).

## Chạy

Cần Node.js ≥ 18, **không cần cài thư viện**.

```bash
npm start            # http://localhost:3000
PORT=8080 DATA_FILE=/duong/dan/db.json npm start
npm test             # kiểm thử bộ đọc tin nhắn ngân hàng
```

Hoặc Docker:

```bash
docker build -t thuchi .
docker run -d -p 3000:3000 -v thuchi-data:/data --name thuchi thuchi
```

Dữ liệu lưu trong 1 file JSON (`data/db.json`), tự sao lưu mỗi ngày vào `data/backup/` (giữ 14 bản).

### Đưa lên mạng để cả nhà dùng

Để điện thoại của mọi người (và app chuyển tiếp SMS) truy cập được, máy chủ cần một địa chỉ **HTTPS** công khai, ví dụ:
- VPS / máy tính ở nhà + Cloudflare Tunnel hoặc Caddy (tự có HTTPS);
- Dịch vụ như Railway, Render, Fly.io (nhớ gắn ổ đĩa lưu trữ cho thư mục dữ liệu, nếu không dữ liệu sẽ mất khi khởi động lại).

Sau đó mở trang trên điện thoại → **Thêm vào màn hình chính**.

## Nguồn giá

- Vàng: SJC (`sjc.com.vn`), dự phòng Bảo Tín Minh Châu (`api.btmc.vn`). Giá quy về **VND / chỉ** (1 lượng = 10 chỉ).
- USD: Vietcombank (`portal.vietcombank.com.vn`), dự phòng `open.er-api.com`.
- Cache 10 phút. Các nguồn này là công khai/không chính thức nên có thể đổi định dạng — khi đó vào **Gia đình → Giá vàng / tỷ giá nhập tay** để nhập giá.

Tổng tài sản tính vàng theo giá *tiệm mua vào* và USD theo tỷ giá *mua vào* (giá bạn thực nhận nếu bán).

## Bảo mật

- Mỗi thiết bị có token riêng (lưu dạng băm trên máy chủ); gỡ thiết bị là token mất hiệu lực ngay.
- Giới hạn số lần nhập mã sai theo IP. Nên bật **Duyệt thiết bị mới** nếu chia sẻ mã rộng.
- Địa chỉ webhook là bí mật — ai có nó có thể đẩy giao dịch vào mục Chờ duyệt. Đổi được bất cứ lúc nào.

## Cấu trúc

```
server.js          API + phục vụ giao diện (node:http, không phụ thuộc)
lib/bankparse.js   đọc tin nhắn ngân hàng
lib/rates.js       lấy giá vàng, tỷ giá
lib/store.js       lưu trữ file JSON
public/            giao diện (HTML/CSS/JS thuần, PWA)
test/              kiểm thử
```
