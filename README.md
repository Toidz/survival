# Blocky Royale

Game battle royale đồ họa khối vuông chạy trên trình duyệt: 30 người trên một hòn đảo đồ chơi, ai còn trụ lại cuối cùng thì thắng.

## Chơi một mình

Mở `index.html` bằng trình duyệt (cần có mạng để tải thư viện 3D). Bạn đấu với bot.

## Chơi mạng cùng bạn bè (LAN)

Cần cài [Node.js](https://nodejs.org) 16 trở lên. Không phải cài thêm thư viện nào.

1. Trong thư mục này, chạy:
   ```
   npm start
   ```
   (hoặc `node server.js`; muốn đổi cổng thì đặt biến môi trường `PORT`, ví dụ `PORT=4000`)
2. Server in ra các địa chỉ. Bạn mở `http://localhost:3000`, nhập tên rồi bấm **Tạo phòng**. Bạn nhận được mã phòng 4 chữ cái.
3. Bạn bè dùng chung mạng Wi-Fi/LAN mở địa chỉ `http://<IP-máy-bạn>:3000` mà server in ra, nhập mã phòng rồi bấm **Vào phòng**.
   Có thể gửi luôn đường dẫn kèm mã, ví dụ `http://192.168.1.10:3000/#ABCD`.
4. Chủ phòng bấm **Bắt đầu cho cả phòng**. Phần chỗ trống còn lại sẽ do bot lấp đủ 30 người.

Mỗi phòng có tối đa 16 người thật.

### Cách hoạt động

- `server.js` chỉ phục vụ trang game và chuyển tiếp tin nhắn qua WebSocket.
- Trình duyệt của **chủ phòng** chạy toàn bộ luật chơi: bot, vòng bo, sát thương, loot, thính. Vì vậy chủ phòng phải **để tab game luôn mở và hiển thị**. Nếu chuyển tab, trình duyệt sẽ làm chậm game của cả phòng.
- Người vào phòng tự điều khiển nhân vật của mình rồi gửi vị trí và lệnh (bắn, nhặt, hồi máu…) lên chủ phòng. Kết quả trúng đạn, máu và túi đồ do chủ phòng quyết định.
- Chủ phòng thoát thì phòng đóng, mọi người quay về chơi đơn.

## Chơi qua Internet: deploy lên Render

Render cần lấy code từ một repo GitHub (hoặc GitLab). Repo chỉ cần 5 file: `index.html`, `server.js`, `package.json`, `render.yaml`, `README.md`.

1. Đưa thư mục này lên một repo GitHub.
2. Vào [dashboard.render.com](https://dashboard.render.com) → **New** → **Blueprint**, rồi chọn repo. Render đọc `render.yaml` và tạo dịch vụ web `blocky-royale`.
   Nếu tạo tay bằng **New → Web Service**: Runtime chọn `Node`, Build Command `echo ok`, Start Command `node server.js`, Health Check Path `/healthz`.
3. Deploy xong, bạn có địa chỉ dạng `https://blocky-royale-xxxx.onrender.com`. Mở địa chỉ đó, bấm **Tạo phòng**, rồi bấm **Sao chép link mời** và gửi cho bạn bè. Link có dạng `https://…onrender.com/#ABCD`; ai mở link thì mã phòng được điền sẵn.

Server tự nhận cổng Render cấp (`PORT`) và địa chỉ công khai (`RENDER_EXTERNAL_URL`). Trên host khác có thể đặt biến `PUBLIC_URL`. Trang được tải qua `https`, game tự kết nối bằng `wss`.

Lưu ý với gói Free của Render:
- Sau khoảng 15 phút không ai truy cập, server ngủ. Lần mở đầu tiên sau đó mất khoảng 1 phút. Nếu thấy báo không kết nối được, chờ một lát rồi tải lại trang.
- Khi Render deploy lại hoặc khởi động lại server, mọi phòng đang chơi bị đóng.
- Gói Free có giới hạn số giờ chạy mỗi tháng. Muốn chạy 24/7 thì dùng gói trả phí.

Server có sẵn các giới hạn chống spam: tối đa 300 phòng cùng lúc, 24 kết nối mỗi IP, 240 tin nhắn mỗi giây mỗi người. Server cũng gửi ping 20 giây một lần để kết nối không bị proxy cắt.

### Lưu ý

- Nếu bạn bè không vào được, kiểm tra tường lửa Windows có cho phép Node.js nhận kết nối ở cổng 3000 (mạng Private) hay không.
- Bản này dành cho chơi với người quen: máy chủ tin dữ liệu người chơi gửi lên, nên chưa có chống gian lận.
- Qua Internet, độ trễ phụ thuộc vào khoảng cách từ người chơi và chủ phòng tới server Render. `render.yaml` đặt sẵn vùng `singapore` (gần Việt Nam). Nếu người chơi ở nơi khác thì đổi vùng cho gần họ.
- Trang artifact trên claude.ai chỉ chơi được một mình, vì trang đó chặn kết nối WebSocket.

## Điều khiển

| Phím | Tác dụng |
|---|---|
| WASD, Shift, Space | Di chuyển, chạy, nhảy |
| Chuột trái / phải | Bắn / nhắm (AWM có ống ngắm) |
| F | Nhảy khỏi máy bay, bung dù sớm |
| E | Nhặt hoặc đổi súng, mở thính |
| 1 2 3, R | Đổi vũ khí, nạp đạn |
| 4 5 6 | Băng gạc, túi cứu thương, nước tăng lực |
| G / B | Bom nảy / khối tường tạm |
| V / M | Góc nhìn thứ 1–3 / bản đồ lớn |
