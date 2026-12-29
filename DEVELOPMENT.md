# 规律生活开发说明

规律生活 1.6.1 已在本地定版，标签为 `v1.6.1`，需要 NextTodo 插件接口 1.10。仓库为 [nexttodo-regular-life](https://github.com/Meng-Yu-Li/nexttodo-regular-life)。

## 1.6.1 定版记录

- 正式安装包位于 `../_发布包/规律生活-1.6.1.zip`，SHA-256 为 `caab3e554f8e500b16cd920dd3d24cdd968424023e70bc19380fa89f011544a0`。源码快照位于 `../_归档/规律生活/规律生活-1.6.1-源码.zip`。1.5.0 旧正式包与同版本的文档测试包分开保存。
- 新增快速打卡、分组筛选、周起始日设置和数值增量输入。周表宽度不超过 840 CSS 像素时，「放弃本次」固定在习惯名同行右侧，上次达标信息和统计分别换行。
- 在 Android 17、NextTodo 1.8.1491、本地插件 1.6.1 上核对了两条待打卡习惯。屏幕为 1280 × 2772，系统字号比例为 1.0。两条记录的名称与按钮区域都上下对齐，文字中心高度差分别为 1 和 0 个物理像素。此次真机核对未写入打卡数据。
- 单元测试覆盖旧数据与计划计算。Edge 测试使用宿主组件及模拟存储，覆盖打卡、撤销、分组、补卡、数值录入、设置及跨日刷新。另用移动设备模拟检查了中英文长名称在 6 种宽度和 3 种字号下的布局。

## 运行和检查

使用 Node.js 22.22 或更高的 22.x 版本。依赖版本以 package-lock.json 为准，Windows PowerShell 限制脚本运行时可用 npm.cmd。

```sh
npm ci
npm test
npm run build
npm run check -- --strict
npm run test:browser
npm run dev
```

- `npm test` 使用 Node 内置测试器，覆盖日期、周起始日、计划、连续记录、旧存储、数值累加和删除队列。
- `npm run test:browser` 在构建后用 playwright-core 打开本机 Edge，无需登录。可用环境变量 `BROWSER_CHANNEL=chrome` 切换到 Chrome。默认用模拟宿主测试各入口和宽度。将 `NEXTTODO_COMPONENTS` 指向 NextTodo 仓库的 `apps/web/src/plugins/components.ts` 可额外加载本插件用到的原生组件。测试中的存储、宿主界面调用和主题参数均为模拟。
- `npm run dev` 供网页版和桌面端预览。首次添加快捷入口和设置页需要重新从文件安装，之后在开发者模式下查看修改。手机需要安装构建好的包。
- GitHub Actions 由 v 开头的版本标签触发，检查标签、运行测试、构建和严格检查后发布 dist/plugin.zip。不可直接压缩源码目录，HTML 入口引用的 TypeScript 和 CSS 由官方工具内联。
- 开发中的测试包放在上级目录的 `修改中/`。公开发布前还需在相应设备复核应用图标菜单、托盘、键盘、返回、跨设备同步和深浅色，并更新市场截图。

## 维护入口

1.5.0 仅提交了打包后的页面。1.6.0 从历史标签 v1.4.3 恢复开发源码，升级前重建的 index.html、panel.html 与 v1.5.0 发布包逐字节相同。

- `plugin.json` 声明主页 life、面板 today、设置页、快捷入口 checkin 和数值对话框 amount。快捷入口和 Android 键盘调用使用 1.10 接口，无新增权限和后台。
- `src/main.ts` 负责周表、筛选和习惯编辑。`src/panel.ts` 依照 nt.context.place 分派面板、小窗和数值对话框。主页面和面板通过 nt.ui.dialog 打开数值输入，小窗内直接输入。
- `src/settings.ts` 调整周起始日，保存时保留设置对象里的其他字段。`src/live.ts` 合并并发读取，监听数据、语言、可见性变化，每分钟只比较本地日期。数据事件只读。
- `src/model.ts` 维护计划、按日达标、统计和存储。周视图按本地日期计算，跨夏令时按日历日取差。小窗和面板通常只拉取最近一周的数值，滚动间隔或旧版自动起始日需要更早记录。

## 兼容性

保留 1.5.0 的 `habit:<id>`、`log:<id>:YYYY-MM-DD`、`skip:<id>:YYYY-MM-DD` 和 `settings.weekStart`。旧 ID 不变，新习惯使用 nt.id()。只有用户确认删除时才写入 `deleted:<id>` 标记。每批最多清理 20 条，剩余记录在后续打开主页时继续处理，避免同步顺序不同造成误删。

数值记录仍按习惯和日期各保存一个累计值。提交时重读该值，同一窗口防止重复提交。多台设备离线同时改同一条记录仍遵循宿主对同一键的同步规则，不能保证自动合并。文件安装与 GitHub 安装使用不同插件 ID，测试时要区分数据来源。
