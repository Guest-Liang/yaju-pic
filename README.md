# yaju-pic

地址：  
https://yaju-pic-tool.guestliang.icu/

鸦居老师图片查询与维护工具。前端使用 Vue 3 + TypeScript，后端使用 Cloudflare Worker + TypeScript；静态资源、API、D1 与 R2 由同一个 Worker 提供。

## 目录

```text
src/                    Vue 前端
  components/           日期、关键词和站点导航组件
  config/               原站作者主页超链接
  views/                查询页和上传页
  lib/                  API 与格式化工具
worker/                 Cloudflare Worker API 与 Access JWT 校验
shared/tags.json        人工维护的关键词建议
migrations/             D1 迁移
cloudflare.config.ts    Worker、域名、Access、D1、R2 与静态资源配置
vite.config.ts          Vue + Cloudflare Vite 构建配置
```

上传页的“退出登录”会访问同域 `/cdn-cgi/access/logout`，主动撤销当前 Cloudflare Access 会话。

## 查询与预览

查询每页返回 10 张，显示当前筛选条件下的图片总数、总页数和当前页，使用上一页、下一页浏览。仅选择开始或结束日期也可查询；起止顺序和真实日历日期会在前后端校验。快捷范围为最近 7 天、15 天和一个月（含今天的 30 天，按北京时间计算）。最多同时使用 5 个关键词，保留现有文件名匹配与 AND 规则。

点击「随机 3 张」可从全部图片或当前筛选结果中随机抽取最多 3 张，点击「换一组」重新抽取。每组内不重复，匹配不足 3 张时只显示实际匹配的图片。随机结果使用三列瀑布流，每张图片等宽，按原始宽高比完整展示。

普通查询按原始宽高比例排列为瀑布流。点击图片进入大图预览，使用左右方向键、下方按钮或在适应屏幕时左右滑动切图。支持滚轮和双指缩放、双击放大与还原、放大后拖动、复制链接及打开原图。按 Esc 或点击关闭按钮返回原来的浏览位置。

列表按需加载原图，不预取下一组。普通查询的大图预览可以跨页，切到下一页时才请求该页的信息并加载当前图片。

## Cloudflare Workers Builds

构建使用 `.node-version` 指定的 Node.js 和 `('./package.json').packageManager` 指定的 `npm`。

项目通过 `.npmrc` 的 `engine-strict=true` 在安装依赖时检查 Node.js 和 npm 版本，拒绝不符合上述范围的工具链。

Worker 的 `compatibilityDate` 在 `cloudflare.config.ts` 中设为 `2026-10-06`。它控制 Cloudflare 运行时的兼容行为，与构建时使用的 Node.js 版本分别配置。

Workers Builds 支持从 `packageManager` 选择 npm 版本。下方的构建和部署命令也会通过 `npx` 显式使用该版本。

### 后台配置一次

在 Worker 的「设置 → 构建」中设置：

| 配置项 | 值 |
| --- | --- |
| 生产分支 | `main` |
| 根目录 | `/` |
| 构建变量 | `SKIP_DEPENDENCY_INSTALL=1` |

构建命令：

```sh
npx --yes "$(node -p "require('./package.json').packageManager")" run ci:build
```

部署命令：

```sh
npx --yes "$(node -p "require('./package.json').packageManager")" run deploy
```

### 仓库中维护

| 要修改的内容 | 修改位置 |
| --- | --- |
| npm 版本 | `package.json` → `packageManager` |
| Node.js 构建版本 | `.node-version`（后台如有 `NODE_VERSION` 覆盖值，也需同步或移除） |
| 安装、检查和构建步骤 | `package.json` → `scripts.ci:build` 及其调用的脚本 |
| 部署命令或参数 | `package.json` → `scripts.deploy` |
| 应用依赖 | `package.json` 和 `package-lock.json` |
| Worker、域名及 D1/R2 绑定 | `cloudflare.config.ts` |
