# Cosmic Tower — Reel 180 giây: Hướng dẫn quay khung hình trên laptop

Reel 3 phút, 6 shot, 5.550 khung hình (5.400 khung phim + 150 khung nối dissolve),
quay từng khung bằng trình duyệt trên laptop có GPU thật — khoảng **14–19 phút**.

> **Bản v2 (3/12/2026):** sửa lỗi crash bản v1 (script dùng `require()` trong file
> `.mjs`), khóa số khung chờ ở **16 rAF** và thêm bước **warm-up tự kiểm tra**
> (xem mục "Bẫy tối/sáng" bên dưới). Tải lại script mới trước khi chạy.

## File track đã nằm sẵn trên site

`settings-shot01.json` … `settings-shot06.json` đã up lên
https://tritruongarch.github.io/cosmic-tower-3dgs/
— script tự tải thông số từ đó, Trí không cần copy file track tay.

## Chuẩn bị (làm 1 lần)

1. Cài **Node.js LTS** từ https://nodejs.org (bản 20 trở lên), rồi mở lại PowerShell.
2. Tạo thư mục làm việc và tải script về:
   ```powershell
   mkdir cosmic-tower-180s; cd cosmic-tower-180s
   curl -o capture-180s.mjs https://raw.githubusercontent.com/tritruongarch/cosmic-tower-3dgs/main/capture-180s.mjs
   ```
   (hoặc tải file `capture-180s.mjs` từ trang repo rồi copy vào thư mục này)
3. Cài thư viện:
   ```powershell
   npm init -y
   npm install playwright pngjs
   npx playwright install chromium
   ```
   (Đã có sẵn Google Chrome thì thêm cờ `--chrome` ở các lệnh dưới thay cho bước này.)

## Quay

4. **Mở OBS Studio, bắt đầu quay màn hình** — đoạn quay này là tư liệu BTS
   (đúng qui trình 4-tool: 1 lượt chạy, 2 sản phẩm: phim + BTS).
5. Kiểm độ nét (khóa số khung chờ — làm 1 lần, ~1 phút):
   ```powershell
   node capture-180s.mjs --check
   ```
   Script tự chụp cùng 1 khung sau 4/8/12/16/20 khung hình chờ, đo PSNR giữa
   các lần chụp, và khóa con số nhỏ nhất mà ảnh đã hội tụ. Bình thường sẽ khóa ở **16**.
6. Quay hết 6 shot:
   ```powershell
   node capture-180s.mjs --all
   ```
   Cửa sổ trình duyệt **phải luôn ở phía trước, không thu nhỏ, không khóa màn
   hình** suốt lúc quay. Script tự bỏ qua khung nào đã chụp rồi nên nếu lỡ
   tắt giữa chừng thì chạy lại lệnh `--all` là nó quay tiếp từ chỗ dừng.
7. Kiểm bằng mắt vài khung đầu mỗi shot (đặc biệt **shot02 `frame_00000`**:
   phải là góc khít FOV 58°, người ngồi trên ban công kính hiện lớn, không
   phải góc rộng). Nếu khung nào sai, báo Muse trước khi quay tiếp.

## Bẫy tối/sáng — đọc kỹ trước khi quay

Màn hình viewer sau khi mở trang sẽ **tối một lúc rồi mới sáng lên** (trời đen,
không thấy Trái Đất / mắt xoáy). Khung nào chụp lúc còn tối là **hỏng, phải
quay lại**. Script v2 tự làm warm-up: mỗi shot nó chụp thử khung 0 nhiều lần
cho tới khi thấy màn hình sáng lên mới bắt đầu quay thật — Trí chỉ cần nhìn
dòng log có chữ `FLIP CONFIRMED` là yên tâm. Nếu log báo `WARN — no flip`,
dừng lại, xem khung đầu bằng mắt rồi hãy quay tiếp.

Khung ĐÚNG: trời sáng, thấy rõ mắt xoáy xanh + Trái Đất + tháp kính + người ngồi.
Khung SAI: trời tối đen, chỉ thấy tháp mờ mờ.

## Gửi khung về cho Muse ráp phim

8. Nén thư mục `frames/` thành zip rồi up lên Google Drive gửi link cho Muse.
   - PNG mặc định: ~11–16 GB. Nặng quá thì quay lại bằng JPEG:
     `node capture-180s.mjs --all --format jpeg` (~2 GB, chất lượng 95).
   - Muse ráp bằng ffmpeg + lời dẫn tiếng Anh + nhạc nền rồi gửi lại Trí duyệt.

## Sự cố thường gặp

- `track ... not on site (HTTP 404)`: GitHub Pages chưa build xong sau khi up
  file track — đợi ~2 phút rồi chạy lại.
- Trình duyệt mở nhưng màn hình đen / khung mờ: đợi thêm vài giây cho file SOG
  tải xong; chạy lại `--check` để khóa số khung chờ cao hơn.
- Muốn quay 1 shot riêng: `node capture-180s.mjs --shot 2`.

## Thông số đã khóa (Neon xác nhận 3/12/2026)

- 6 file track riêng (không gộp 1 file — spline sẽ vượt biên giữa các shot).
- Shot 01–05: 2 keyframe + 30 khung nối dissolve (+1,0 giây).
  Shot 06: 3 keyframe (đầu shot, về đúng hero lúc 13 giây, cuối shot).
- 1080×1920, 30 hình/giây, startMode animTrack, spline, smoothness 1.
- Chờ **16 khung hình** sau mỗi lần `scrubTo` (khóa bằng `--check`).
- Tổng: shot01 780 + shot02 930 + shot03 1080 + shot04 930 + shot05 1080
  + shot06 750 = **5.550 khung**.
