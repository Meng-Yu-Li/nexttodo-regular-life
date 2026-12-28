# 规律生活 · 开发维护说明

这个文件给维护者看，不打进插件包。用户安装与设置见 [README.md](README.md)。

## 基本情况

- 类型：功能插件
- 当前版本：1.5.0
- 接口版本：api 1.0
- GitHub 仓库：https://github.com/Meng-Yu-Li/nexttodo-regular-life
- 最新发布包：`..\_发布包\规律生活-1.5.0.zip`
- 插件简介：按自己的节奏养成习惯，支持灵活计划、数值记录、每日打卡与连续天数。

## 目录说明

- `plugin.json`：插件清单与扩展点。
- `index.html`、`panel.html`：主页面和面板页面。
- `icon.svg`、`screenshots/`：图标与市场截图。
- `README.md` / `README.en.md`：中英文用户说明。

## 构建与发布

仓库没有 `package.json`，使用官方 CLI：

```sh
npx @nexttodo/plugin@1.7.0 build
npx @nexttodo/plugin@1.7.0 check dist/plugin.zip --strict
```

更新 `plugin.json` 的 `version` 后提交，打 `vX.Y.Z` 标签推送，由 GitHub Actions 构建 Release。

## 注意事项

- 按旧需求改造时先核对版本基线（旧任务指定过 1.4.3，不要误用 1.4.5）。
- 打卡与连续天数依赖本地日期，修改时注意跨天和补卡逻辑。