# KDByyh.github.io

岳宇涵（KDByyh）的个人主页，使用原生 HTML、CSS 和 JavaScript 构建，无需构建步骤。

## 预览

![液态玻璃首页预览](docs/preview-home.jpg)

![纯净模式 · 粒子弧形反应堆预览](docs/preview-pure.jpg)

## 功能

- 液态玻璃风格的主页，使用指定照片作为全屏背景（带轻微呼吸式漂移）
- 一键切换「纯净模式」：全屏 Three.js 粒子弧形反应堆（Arc Reactor）互动动画，仅保留右上角切换按钮
- 鼠标 / 触摸拖拽可旋转视角，滚轮 / 双指缩放，右键拖拽平移，双击复位视角；`R` 重启动画，`Esc` 或右上角按钮返回主页；无 WebGL 时显示静态 SVG 备用图
- 响应式布局、键盘焦点样式、减少动态效果 / 减少透明度偏好支持
- 模式选择会保存在本地，下次打开保持上次状态
- SEO：Open Graph、Twitter Card、JSON-LD、sitemap 与 robots.txt

## 本地预览

```bash
python3 -m http.server 8000
# 打开 http://localhost:8000
```

纯净模式依赖 ES Module 与 WebGL，请通过 HTTP 服务访问，不要直接用 `file://` 打开。

推送到 `main` 分支后，GitHub Pages 会自动发布。

## 修改指南

- **文字 / 项目 / 链接**：编辑 `index.html`
- **背景图片**：替换 `assets/bg/hero-960.webp` 与 `hero-1920.webp`；如文件名变化，同步修改 `index.html` 中的预加载与 `img` 标签
- **玻璃质感 / 布局 / 配色**：`styles.css` 顶部的 CSS 变量
- **弧形反应堆**：`assets/js/reactor.js`
- **头像**：`assets/img/avatar.webp`（来自 GitHub 公开头像）
- **社交分享图**：`assets/img/og-cover.jpg`
- **域名**：若绑定自定义域名，请同步修改 `index.html` 的 canonical / Open Graph 地址、`robots.txt` 与 `sitemap.xml`

## 资源说明

- 背景图片使用用户指定的 `屏幕截图 2026-06-06 171920.png`，中心裁切为 16:10 并转为 960 / 1920 两档 WebP。`Screenshots` 文件夹中的其他个人截图未上传。
- 纯净模式的粒子反应堆改编自 Kam 公开的 CodePen 作品（CodePen 公共 Pen 采用 MIT 许可），已去掉原作者的文字 HUD 与品牌，仅保留粒子视觉、几何边框与站内切换按钮。完整署名与许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
- Three.js 0.170.0 及 Bloom、OrbitControls 等 add-ons 以本地文件形式放在 `assets/js/vendor/`，仅在悬停 / 聚焦开关或进入纯净模式时按需加载，许可证见 `assets/js/vendor/THREE-LICENSE.txt`。
- 字体 Manrope（SIL Open Font License 1.1）以本地 woff2 形式引入，仅包含拉丁字符子集；中文使用系统字体。
- 页面视觉参考了 [StyleKit 液态玻璃风格](https://www.stylekit.top/zh/styles/liquid-glass)；纯净模式的粒子视觉基于 [Kam 的 Arc Reactor CodePen](https://codepen.io/editor/kam_UIX/pen/01a25aad-7d1c-7ca0-8e18-87738dfa1939) 改编，详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
