# 口播片段 · Codex 换肤(手绘速写本)

一支 5.6 秒、1920×1080 / 30fps 的无声手绘动态短片。

**构思**:速写本上铅笔画出一扇发灰的终端窗口("从这样"),两滴水彩落下把它"换了肤"("变成这样");随后同一条轮廓游成一条挂着价签的鱼——"现在已经有人把这个东西放在闲鱼上卖了"。全片一个镜头,转场全靠变形与接力。分镜与转场设计见 [TREATMENT.md](TREATMENT.md)。

## 技术
- `src/scene.js`:Canvas 2D 逐帧绘制,每帧只由帧号决定(整数哈希代替随机数)。线条每 2 帧重抖(line boil)、笔触收尖;水彩 multiply 叠纸纹;快速段 12 子帧、其余 4 子帧累积运动模糊;纸纹与颗粒程序生成。
- `render.mjs`:本地 http 服务 → puppeteer-core 驱动本机 Chrome 按帧截 PNG → 流式写入 FFmpeg(H.264、yuv420p、无音轨)。
- `subtitles.srt`:字幕原文,`init()` 会校验画面上的字与字幕逐字一致。

## 重新渲染
需要 Node 18+、FFmpeg、本机 Google Chrome(或设 `PUPPETEER_EXECUTABLE_PATH`)。
```bash
npm ci
node render.mjs            # 输出 ./op55-hd.mp4
node render.mjs --qa       # 确定性检查 + 关键帧联系表 out/qa/sheet.png
node render.mjs --serve    # 浏览器预览
```

## 素材与许可
- 字体:霞鹜文楷 LXGW WenKai(npm `lxgw-wenkai-webfont`),SIL Open Font License 1.1,见 `fonts/LXGW-WenKai-OFL.txt`。
- 其余画面(纸纹、颗粒、插画)全部由代码生成,无外部图片与音乐。

## 许可

[PolyForm Noncommercial 1.0.0](LICENSE)。个人、学习等非商业用途随便用、随便改；商用请先联系作者。

以上只管作者写的代码。字幕文字、原音和字体不在此列，各自保留原有权利。
