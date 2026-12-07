# Chém Trái Cây – chém trái cây bằng tay qua camera

Game trình duyệt: bật camera, giơ ngón trỏ, vung tay để chém trái cây. Né bom. Không có camera thì chơi bằng chuột/cảm ứng.

Chơi: https://chemtraicay.tanninh.id.vn

- `game/` – bản chạy (HTML/Canvas, không cần build)
- Nhận dạng tay: MediaPipe Hand Landmarker (Apache-2.0), chạy trong Web Worker, hình camera không rời khỏi máy
- Âm thanh, vết nước: Kenney (CC0)
- Hình trái cây: vẽ bằng AI (Gemini) cho game này
- `tools/e2e-camera.js` – test tự động bằng camera giả (video ngón tay)

Chạy thử tại máy: `cd game && python3 -m http.server 8797` rồi mở http://localhost:8797 (camera chỉ chạy trên localhost hoặc https).
