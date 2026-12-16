# Cài Sunbee Studio trên máy mới (Windows)

Máy mới cài mới toàn bộ phần mềm, gói và model. Dữ liệu chuyển bằng một file zip qua LocalSend.

## 1. Máy cũ: gói dữ liệu

Chọn **một** trong hai, chạy trong thư mục project bằng PowerShell 7:

| | A. Đầy đủ (khoảng 9 GB) | B. Nhẹ (khoảng 280 MB) |
| --- | --- | --- |
| Lệnh | `pwsh scripts/pack-for-new-machine.ps1` | `node scripts/export-for-new-machine.mjs` |
| File gửi | `E:\sunbee-9gb.zip` | `D:\Projects\sunbee-chuyen.zip` |
| Code, lịch sử git, tài khoản, giọng, skill, âm thanh | có | có |
| Project, video, file tải lên, cache đã tốn AI, template đã học | có | không |
| Bản xuất cũ trong `data/videos` | không, chỉ bản mới nhất (thêm `-AllExports` để lấy hết) | không |
| Cài đặt và API key | có | không (thêm `--with-settings`) |

Cách B chỉ tạo thư mục, nén bằng:

```powershell
[System.IO.Compression.ZipFile]::CreateFromDirectory('D:\Projects\sunbee-chuyen', 'D:\Projects\sunbee-chuyen.zip')
```

**Cả hai cách đều không mang theo** (máy mới cài lại hoặc không cần): `node_modules`, môi trường Python, model AI,
`release`, bản build, cache pip/npm, bản sao lưu database cũ, ảnh trung gian trong `data/scratch`, đăng nhập Threads.

Trước khi gói bản đầy đủ lần cuối, ngừng làm việc trên Sunbee để video và database khớp nhau.
Cài LocalSend trên máy mới (`winget install -e --id LocalSend.LocalSend`), hai máy cùng mạng.

## 2. Máy mới: cài phần mềm

```powershell
winget install -e --id Git.Git
winget install -e --id OpenJS.NodeJS.22
winget install -e --id Python.Python.3.12
winget install -e --id Gyan.FFmpeg
winget install -e --id Google.Chrome
winget install -e --id Microsoft.VisualStudioCode
winget install -e --id ByteDance.CapCut
```

**Đóng rồi mở lại terminal**, sau đó kiểm tra:

```powershell
node -v; python --version; git --version; ffmpeg -version
```

Cần: Node 22, Python 3.12.

## 3. Đặt file vào đúng chỗ

Giả sử LocalSend nhận file zip vào `D:\`. Chuột phải vào file, chọn **Extract All**, giải nén ra `D:\sunbee-chuyen`
(bản đầy đủ cũng giải nén vào đúng tên này), rồi:

```powershell
New-Item -ItemType Directory -Force D:\Projects, "$env:USERPROFILE\.claude\projects\d--Projects-Sunbee-Studio"
Move-Item D:\sunbee-chuyen\Sunbee-Studio D:\Projects\
Move-Item D:\sunbee-chuyen\capcut-mcp D:\Projects\
Move-Item D:\sunbee-chuyen\claude-memory "$env:USERPROFILE\.claude\projects\d--Projects-Sunbee-Studio\memory"
```

Nên giữ đúng đường dẫn `D:\Projects\Sunbee-Studio`: ghi chú của Claude và các lệnh ở dưới dựa vào nó.

Mọi lệnh từ đây chạy trong project:

```powershell
cd D:\Projects\Sunbee-Studio
```

## 4. Gói Node

```powershell
npm ci
```

## 5. Công cụ ảnh (`data/python`)

Cài đúng phiên bản đang dùng, rồi script tải 2 model (LaMa khoảng 200 MB, SAM khoảng 360 MB):

```powershell
python -m venv data\python
data\python\Scripts\python.exe -m pip install torch==2.15.0 torchvision==0.29.2 numpy==2.5.5 pillow==13.0.0 opencv-python-headless==5.1.0.95 segment-anything==1.0 faster-whisper==1.2.1 --extra-index-url https://download.pytorch.org/whl/cpu
npx tsx scripts/setup-image-tools.ts
```

Model Whisper nghe lại giọng đọc (khoảng 1,6 GB):

```powershell
data\python\Scripts\python.exe -c "from faster_whisper import WhisperModel; WhisperModel('large-v3-turbo', device='cpu', compute_type='int8', download_root='data/models/whisper')"
```

## 6. Video vẽ bằng code

Cài HyperFrames, Chrome ẩn, WhisperX, model căn lời tiếng Việt và ảnh mẫu phong cách. Phải chạy **sau bước 5**.

```powershell
npx tsx scripts/setup-code-video.ts
```

Lỗi giữa chừng thì chạy lại, phần đã xong được bỏ qua.

## 7. Giọng đọc (VieNeu)

```powershell
python -m venv data\voice-engine-venv
data\voice-engine-venv\Scripts\python.exe -m pip install -r server\services\voice\python\requirements.txt vieneu==3.8.4

$env:HF_HOME = "$PWD\data\voice-engine-cache"
$env:TORCH_HOME = $env:HF_HOME
$env:HF_HUB_DISABLE_SYMLINKS = "1"
data\voice-engine-venv\Scripts\python.exe -c "from vieneu import Vieneu; Vieneu()"
Remove-Item Env:HF_HOME, Env:TORCH_HOME, Env:HF_HUB_DISABLE_SYMLINKS
```

## 8. Phóng to ảnh (Real-ESRGAN)

```powershell
New-Item -ItemType Directory -Force data\tools, data\cache
Invoke-WebRequest https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-windows.zip -OutFile data\cache\realesrgan.zip
Expand-Archive data\cache\realesrgan.zip data\tools\realesrgan -Force
Remove-Item data\cache\realesrgan.zip
```

## 9. Chạy Sunbee

```powershell
npm run prod:deploy
npm run prod
```

Mở `http://localhost:4400`, đăng nhập bằng tài khoản cũ. Muốn có cửa sổ app Windows: `npm run prod:app`.

## 10. Claude

```powershell
npm install -g @anthropic-ai/claude-code
cd D:\Projects\capcut-mcp
npm ci
cd D:\Projects\Sunbee-Studio
claude mcp add --scope user capcut-eyes -- node D:/Projects/capcut-mcp/server.mjs
claude mcp add --transport http sunbee http://127.0.0.1:4317/mcp
```

Skill của project nằm trong `.claude/skills` nên đã đi theo code. Skill cá nhân tự đồng bộ khi đăng nhập Claude.
`cua-driver` (nếu còn dùng) cài lại theo hướng dẫn của hãng rồi thêm bằng `claude mcp add`.

## 11. Đăng nhập lại

- **GitHub:** tạo SSH key mới (`ssh-keygen -t ed25519`), thêm vào tài khoản GitHub.
- **Claude** (VS Code và Claude Desktop), **CapCut**, **Threads**.
- **API key:** nhập lại trong Settings nếu không dùng `--with-settings`.

## 12. Kiểm tra trước khi bỏ máy cũ

- [ ] Đăng nhập Sunbee được.
- [ ] Library → Skills và Documents còn đủ.
- [ ] Nghe thử một giọng đọc.
- [ ] Thư viện âm thanh mở và phát được.
- [ ] Tạo một video ngắn, tạo giọng và dựng thử tới khi ra MP4.
- [ ] Mở được bản nháp trong CapCut.
