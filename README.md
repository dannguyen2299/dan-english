# Vở Từ Vựng

Web học từ vựng tiếng Anh chạy tại nhà, cho cá nhân và người thân.

    npm start        # mở http://localhost:4400, máy khác cùng Wi-Fi dùng địa chỉ được in ra
    npm test
    npm run setup    # chỉ cần khi chuyển sang máy mới

- Tiến độ của cả nhà nằm trong `data/english.db`. Mỗi ngày web tự lưu một bản vào `data/backup` (giữ 14 bản), đổi chỗ bằng `BACKUP_DIR=/duong/dan npm start`. Khôi phục: tắt web, xóa `data/english.db*`, chép bản sao lưu vào `data/english.db`, bật lại.
- Luyện nói trên điện thoại cần HTTPS: mở `https://<địa chỉ máy>:4443` và bỏ qua cảnh báo chứng chỉ tự tạo.
- Tự chấm đọc từng từ và cả câu (mục Luyện nói, hoặc trong từng bài): Whisper chạy ngay trên máy này để chép lại lời đọc rồi so với bản đúng. Từ đơn dễ bị nghe nhầm hơn câu. Bản ghi bị xóa ngay sau khi chấm, không gửi ra Internet. Lúc dùng tốn khoảng 1GB RAM, tự tắt sau 10 phút không ai đọc. Máy chỉ nghe ra từ, không chấm phát âm.
- Sửa hoặc thêm từ có sẵn: sửa `content/units-*.txt` và `content/ex2.txt`; từ nói thông dụng thêm vào cuối `content/common-3.txt`; cặp từ ở `content/pairs.txt`, chạy `npm run content`, khởi động lại. Đổi tên bài hoặc đổi từ sẽ làm mất tiến độ của các từ đó.
- Đổi cổng: `PORT=5000 npm start`. Chỉ cho máy này truy cập: `HOST=127.0.0.1 npm start`.
- Không có mật khẩu: ai vào được Wi-Fi nhà đều mở được. Đừng mở cổng này ra Internet.

- Đổi nhạc nền: bỏ file mp3 vào `public/music/menu` (trang chính và lúc luyện tập), `shark`, `meteor` hoặc `honey`. Mỗi lượt chọn ngẫu nhiên một bài trong thư mục.

Nhạc: "Sneaky Snitch", "Monkeys Spinning Monkeys", "Pixelland", "Electrodoodle", "Carefree", "Wallpaper", "Bossa Antigua", "Local Forecast - Elevator" của Kevin MacLeod (incompetech.com), giấy phép CC BY 4.0, đã cắt ngắn và cân lại âm lượng.

Nguồn: hình Noto Emoji (Apache 2.0), phiên âm ipa-dict (MIT), giọng Piper `en_US-hfc_female`, nghe câu bằng faster-whisper và Whisper `small.en` (MIT), font Be Vietnam Pro và Mali (OFL). Nghĩa và câu ví dụ tự soạn. Nhóm từ nói thông dụng chọn theo New General Service List Spoken 1.2 của Browne, Culligan và Phillips (CC BY-SA 4.0).
