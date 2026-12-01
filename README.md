# LemCAE.github.io

个人主页与前端小网页实验田（纯静态 HTML / CSS / JS，无构建步骤，无外部 CDN 依赖）。

## 目录说明

- `index.html` / `about/` / `assets/`：极简 Bento 网格主页、关于页与深浅色主题切换
- `notes/`：与主页同风格的 Markdown 笔记列表页（`notes/index.html`）、阅读器（`notes/view.html`）与文章源文件（`notes/posts/*.md`）
- `data/projects.json`：作品、小工具和笔记的清单
- `tools/`：小工具入口及子网计算、时间戳转换和 JSON 格式化页面
- `ip-lookup/`：IP 地址定位页面，由小工具入口链接
- `C-ppt/`：C 语言知识点复习交互式 Web 课件
- `knowledge/`：中国近现代史纲要复习台、党课题库复习台等交互式学习网页
- `lab/`：非正常人类研究中心、趣味人格测试大厅与通用引擎（[测试开发指南](lab/README.md)）
- `pocket-universe/`：二维牛顿引力模拟器
- `rule-garden/`：二维元胞自动机实验室（[操作与模型](rule-garden/README.md)）
- `city-traffic/`：有向道路、信号和出行需求模拟器（[操作与模型](city-traffic/README.md)）

在仓库根目录运行 `python -m http.server 8765`，访问 `http://localhost:8765/` 可预览主页和作品。新模拟器的测试可用 `node --test rule-garden/tests/*.test.mjs city-traffic/tests/*.test.mjs` 运行。

## 如何添加新的小网页

1. 在仓库根目录新建一个文件夹（例如 `toys/pixel-clock/`），放入你的 `index.html` 和相关静态资源。
2. 打开 `data/projects.json`，在 `"projects"` 数组中添加一条记录：

```json
{
  "id": "pixel-clock",
  "title": "网页标题",
  "subtitle": "一句话副标题",
  "description": "简单介绍一下这个小网页怎么玩。",
  "url": "./toys/pixel-clock/",
  "tag": "趣味实验",
  "year": "2026",
  "featured": false,
  "accent": "emerald",
  "highlights": ["特性一", "特性二"]
}
```

- `featured`: 设为 `true` 时在桌面端占据两列宽度。
- `accent`: 可选 `emerald`、`cyan`、`amber`。
- `tag`: 自动同步生成首页顶部的筛选标签。

小工具登记在同一文件的 `tools` 数组中，会显示在 `/tools/`。`url` 从站点根目录开始填写，小工具条目可省略 `tag`、`year` 和 `featured`。

## 如何添加新的笔记

1. 在 `notes/posts/` 下新建一个 Markdown 文件，例如 `notes/posts/css-grid.md`。
2. 在 `data/projects.json` 的 `"notes"` 数组里添加一条记录：

```json
{
  "id": "css-grid",
  "title": "笔记标题",
  "date": "2026-11-26",
  "category": "前端",
  "summary": "一两句话概括这篇笔记。",
  "url": "./notes/view.html?id=css-grid",
  "file": "./posts/css-grid.md"
}
```

提交并推送到 `main` 分支后，GitHub Pages 会直接上线更新。
