# 井底牌局

网页卡牌构筑小游戏 —— 点开即玩，不用装任何东西。

- 在线版：仓库的 GitHub Pages 地址
- 本地玩：把整个文件夹下载下来，双击 index.html

6 套流派：火球 / 飞弹 / 糖果 / 基米 / 猛击 / 通用，9 回合冲分。

## 发布试玩版

将本目录中的 `index.html`、`assets/`、`_tutorial.html`、`.nojekyll` 和 `README.md` 一起放到 GitHub Pages 的发布目录。保留文件名、大小写和目录结构。下载到本地后先完整解压，再双击 `index.html`。

## 文件说明

- `index.html` 包含加载页、界面结构和资源清单。
- `assets/game.css` 和 `assets/game.js` 分别控制界面样式和游戏逻辑。
- `assets/illustrations.js` 包含卡牌、商店和战斗场景的 SVG 插画。
- `assets/soundbank.js` 包含 63 段音效及其采样位置。
- `assets/prep.mp3` 和 `assets/battle.mp3` 分别是备战和战斗音乐，进入对应场景并与游戏互动后播放。

开局进度按资源大小加权，最后完成音效解码和牌桌初始化。音乐单独按需加载。更新资源时，请同步修改入口文件中对应的版本参数，以便浏览器使用新文件。清单中的 `size` 是文件字节数，`version` 和音乐路径里的 `v` 使用文件 SHA-256 的前 12 位。
