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
- **Đổi tên / gộp người**: đổi tên sửa cả giao dịch cũ; một người bị tách thành 2 tên thì gộp lại ở mục Gia đình.
- **Định kỳ hàng tháng**: đặt khoản tự ghi vào ngày cố định mỗi tháng (tiền vào, tiền ra, chuyển tiền, gửi tiết kiệm). VD: *ngày 10 hàng tháng Bố chuyển 1tr (TK) cho Con* → đến ngày tự trừ TK Bố, cộng TK Con. Có tháng bắt đầu/kết thúc, tạm dừng, chế độ *cần xác nhận* (vào mục Chờ duyệt). Server tự chạy mỗi giờ; nếu server ngủ/tắt thì ghi bù các tháng bị lỡ, không ghi trùng. Chọn "Cuối tháng" cho ngày 31 (tháng ngắn tự lùi về ngày cuối). Khi thêm giao dịch thường có thể bật "Lặp lại hàng tháng".
- **Sổ tiết kiệm**: mở sổ với ngân hàng, kỳ hạn, lãi suất, ngày gửi → app tự tính **ngày đáo hạn** và **lãi dự kiến** (gốc × lãi suất × số ngày / 365, sửa tay được). Theo dõi tiến độ từng sổ, lãi tạm tính đến hôm nay, cảnh báo trên Tổng quan khi sổ còn ≤ 7 ngày hoặc đã đến hạn. **Rút một phần** nhiều lần (sổ 56tr rút 7tr thì còn 49tr, lãi tính trên phần còn lại), **tất toán** (điền sẵn gốc + lãi, về tiền mặt/tài khoản của người đứng tên) hoặc **tái tục** (lãi nhập gốc hoặc rút ra, đổi kỳ hạn/lãi suất mới).
- Tài sản: giá vốn trung bình vàng/USD, lãi/lỗ tạm tính, số dư ban đầu, giá nhập tay khi nguồn giá lỗi.
- Xuất CSV (mở bằng Excel), sao lưu JSON, chế độ tối, tự đồng bộ giữa các máy (15 giây).

## Đưa lên mạng miễn phí (Render + Neon) — khoảng 10 phút

Cần 2 tài khoản miễn phí, không cần thẻ: **Neon** (cơ sở dữ liệu PostgreSQL, lưu dữ liệu vĩnh viễn) và **Render** (chạy web).

**Bước 1 – Tạo cơ sở dữ liệu (Neon)**
1. Vào https://neon.tech → *Sign up* (đăng nhập bằng Google/GitHub).
2. Tạo project: tên tùy ý, *Region* chọn **AWS Asia Pacific (Singapore)**.
3. Ở màn hình *Connect* / *Connection string*, bấm sao chép chuỗi dạng
   `postgresql://user:matkhau@ep-xxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`.

**Bước 2 – Chạy web (Render)**
1. Vào https://render.com → *Get Started* → đăng nhập **bằng GitHub** (tài khoản chứa repo này).
2. Mở link: https://render.com/deploy?repo=https://github.com/alerteptc-mbd/123
   (hoặc *New* → *Blueprint* → chọn repo `alerteptc-mbd/123`, nhánh `claude/vibrant-pascal-jlbzi7`).
3. Render đọc file `render.yaml` và hỏi biến **DATABASE_URL** → dán chuỗi Neon ở bước 1 → *Apply / Deploy*.
4. Đợi 2–3 phút đến khi trạng thái *Live*. Địa chỉ app dạng `https://so-thu-chi-xxxx.onrender.com`.

**Bước 3 – Dùng**
- Mở địa chỉ trên điện thoại → *Tạo gia đình mới* → gửi mã cho người nhà.
- Chọn *Thêm vào màn hình chính* để dùng như app.
- Địa chỉ webhook thông báo ngân hàng (mục Gia đình) giờ là địa chỉ `onrender.com` thật, dùng được cho MacroDroid / Phím tắt.

**Lưu ý gói miễn phí**
- Render free "ngủ" sau 15 phút không ai dùng; app tự gọi chính nó mỗi 10 phút để luôn thức (750 giờ miễn phí/tháng đủ chạy 24/7 cho 1 dịch vụ). Nếu lần đầu mở mất ~30 giây là đang thức dậy.
- Mỗi lần cập nhật code lên nhánh, Render tự deploy lại; dữ liệu nằm ở Neon nên không mất. Nếu Render không tự chạy: cấp quyền kho này cho Render tại https://github.com/apps/render, hoặc bấm *Manual Deploy → Deploy latest commit*.
- Neon free: 0,5 GB — đủ cho hàng trăm nghìn giao dịch.
- Sao lưu định kỳ bằng nút *Sao lưu toàn bộ (JSON)* trong mục Gia đình.

## Chạy

Cần Node.js ≥ 18. Chạy `npm install` một lần (thư viện `pg` cho PostgreSQL).

```bash
npm install
npm start            # http://localhost:3000
PORT=8080 DATA_FILE=/duong/dan/db.json npm start
npm test             # kiểm thử bộ đọc tin nhắn ngân hàng
```

Hoặc Docker:

```bash
docker build -t thuchi .
docker run -d -p 3000:3000 -v thuchi-data:/data --name thuchi thuchi
```

Dữ liệu:
- Không đặt `DATABASE_URL`: lưu trong file `data/db.json`, tự sao lưu mỗi ngày vào `data/backup/` (giữ 14 bản).
- Có `DATABASE_URL=postgres://...`: lưu vào PostgreSQL (bảng `families`, tự tạo). Dùng cho host không có ổ đĩa bền như Render free.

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
server.js          API + phục vụ giao diện (node:http)
lib/bankparse.js   đọc tin nhắn ngân hàng
lib/rates.js       lấy giá vàng, tỷ giá
lib/store.js       lưu trữ: file JSON hoặc PostgreSQL
render.yaml        cấu hình deploy Render
public/            giao diện (HTML/CSS/JS thuần, PWA)
test/              kiểm thử
```
