# 🌐 AI 网页划词+全局翻译助手

> 一款高性能油猴脚本，支持划词翻译与整页极速翻译，采用流式响应、多并发分段、缓存提速方案。

![版本](https://img.shields.io/badge/版本-3.0.0-blue) ![许可证](https://img.shields.io/badge/许可证-MIT-green) ![Tampermonkey](https://img.shields.io/badge/Tampermonkey-兼容-orange)

---

## ✨ 功能特性

- **划词翻译** — 选中任意文本，点击翻译图标即可获得 AI 翻译结果
- **全局翻译（极速）** — 一键翻译整页内容，采用分段并发方案，速度极快
- **流式响应** — 翻译结果逐字显示，体感延迟极低
- **翻译缓存** — 内存+持久化双层缓存，相同文本零延迟返回
- **格式保留** — 翻译时保留原文排版、缩进和特殊格式
- **暗色模式** — 自动跟随系统深色/浅色主题
- **现代 UI** — 毛玻璃效果、弹性动画、渐变配色
- **一键复制** — 翻译结果一键复制到剪贴板
- **自定义配置** — 支持自定义 API 端点、模型、提示词、并发数等

## 📦 安装

### 前提条件

1. 安装 [Tampermonkey](https://www.tampermonkey.net/) 浏览器扩展
2. 拥有一个 OpenAI 兼容的 API Key

### 安装脚本

**方式一：从 Greasy Fork 安装（推荐）**

> 待发布后替换链接

**方式二：从 GitHub 安装**

1. 下载 `translator.user.js` 文件
2. 打开 Tampermonkey 管理面板
3. 点击「实用工具」标签页
4. 将下载的 `.js` 文件拖入页面即可安装

**方式三：直接安装链接**

```
https://raw.githubusercontent.com/YOUR_USERNAME/ai-translator-userscript/main/translator.user.js
```

## ⚙️ 配置

安装后点击右上角的 ⚙️ 齿轮图标，或通过 Tampermonkey 菜单打开设置：

| 配置项 | 说明 | 默认值 |
|--------|------|--------|
| API 接口地址 | OpenAI 兼容接口地址 | `https://api.openai.com/v1/chat/completions` |
| API Key | 你的 API 密钥 | 空 |
| 模型名称 | 使用的 AI 模型 | `gpt-4o-mini` |
| 目标语言 | 翻译目标语言 | `中文` |
| 并发数 | 全局翻译时的并发请求数 | `15` |
| 流式响应 | 逐字显示翻译结果 | ✅ 开启 |
| 翻译缓存 | 缓存已翻译文本 | ✅ 开启 |
| 自定义提示词 | 翻译用的系统提示词 | 见脚本默认值 |

## 🚀 使用方法

### 划词翻译

1. 在任意网页上选中一段文本
2. 选中区域旁会出现一个紫色翻译图标
3. 点击图标，等待翻译结果弹出
4. 可点击复制按钮复制译文

### 全局翻译

1. 点击页面右下角的「翻译整页 (极速)」按钮
2. 页面顶部会出现进度条
3. 翻译完成后按钮变为「还原网页」，点击可恢复原文

### 快捷操作

- `ESC` — 关闭翻译面板和设置面板
- Tampermonkey 菜单 — `⚡ AI 全局极速翻译/还原` / `⚙️ 打开 AI 翻译设置`

## 📐 技术架构

```
translator.user.js
├── 配置管理 (DEFAULT_CONFIG + GM 存储)
├── 缓存系统 (内存 Map + GM 持久化, LRU 500 条)
├── CSS 注入 (CSS 变量 + 暗色模式 + 毛玻璃效果)
├── 设置面板 (overlay + 表单 + 开关组件)
├── 划词翻译 (选区检测 + 触发按钮 + 流式面板)
├── 全局翻译 (TreeWalker + 文本合并 + 分段并发)
└── 事件系统 (mouseup + mousedown + keydown)
```

### 性能优化策略

- **流式响应**：使用 `stream: true` + `moz-chunked-text` 逐字渲染
- **文本合并**：将相邻短文本合并为 ≤500 字的段落，减少 API 请求
- **并发控制**：使用 Worker 池模式，可配置并发数（1-30）
- **双层缓存**：内存 Map（即时命中）+ GM_setValue（跨会话持久化）
- **DOM 优化**：使用 TreeWalker 高效遍历文本节点，避免 innerHTML 重绘

## 🎨 界面预览

| 功能 | 说明 |
|------|------|
| 划词翻译 | 毛玻璃弹窗，渐变标题，弹性动画 |
| 全局翻译 | 底部胶囊按钮，顶部流光进度条 |
| 设置面板 | 居中弹窗，分组表单，Toggle 开关 |
| 暗色模式 | 自动跟随系统，全组件适配 |

## 🔧 兼容性

- **浏览器**：Chrome / Firefox / Edge / Safari（需 Tampermonkey 或 Violentmonkey）
- **API**：兼容所有 OpenAI 格式的接口（OpenAI、DeepSeek、通义千问、Moonshot 等）
- **页面**：HTTP / HTTPS / 本地 file:// 协议

## 📋 更新日志

### v3.0.0
- ✨ 新增流式响应，翻译结果逐字显示
- ✨ 新增翻译缓存系统（内存+持久化）
- ✨ 新增暗色模式自动适配
- 🎨 全新 UI 设计，毛玻璃效果+弹性动画
- ⚡ 优化文本合并策略，减少 API 请求
- ⚡ 优化 DOM 操作性能
- 🐛 修复 ESC 快捷键关闭面板

### v2.0.0
- 全局翻译分段并发方案
- 设置面板重设计

### v1.0.0
- 基础划词翻译功能
- 全局翻译功能

## 📄 许可证

MIT License

## 🤝 贡献

欢迎提交 Issue 和 Pull Request！

---

<p align="center">
  <sub>用 ❤️ 和 AI 构建</sub>
</p>