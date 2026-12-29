# claude 中文（iPad 网页版）

Android 版 claude 中文的网页版，在 iPad 的 Safari 里“添加到主屏幕”后像应用一样全屏使用，可以离线。
学习逻辑、出题和判断都从 Android 版逐行移植，用 Android 的回放数据核对过；进度文件 `progress.json` 和 Android 版、电脑网页版通用。

## 本地运行

```bash
python3 tools/build.py        # 从 ../HanziCards 复制数据，生成 data/files.json 和 shell.js
python3 -m http.server 8790 --bind 0.0.0.0 --directory ~/code/phone/HanziPad
```

打开 `http://localhost:8790/`。本地调试时默认不启用离线缓存，改了文件刷新就能看到；地址加 `?offline` 才会注册 Service Worker。
## 发布更新

1. 改了 Android 版的数据就先运行 `python3 tools/build.py`（复制数据）；只改了代码就运行 `python3 tools/build.py --shell`。
   两者都会重写 `shell.js`：应用的版本号，加上每组数据（base、strokes、sounds、stories、words）按内容算出的版本号。
2. `node --test test/`，然后提交、推送到 main，GitHub Pages 几分钟后更新。大批录音要分成每次几 MB 的提交推送，一次太大会被断开。
3. iPad 联网打开、或者从后台切回来时（最多每小时一次）检查新版本，在后台下载好以后，停在“今天”页、没有打开别的页面时自动换上。
   浏览器靠 `sw.js` 的内容判断有没有新版本，所以构建时会把 `shell.js` 的版本号写进 `sw.js`，不要手改那一行。
   数据按组缓存：哪组的版本号变了，只重新下载那一组；进度和设置不受影响。

## 测试

```bash
node --test test/
```

- `replay.test.mjs`：回放 Android 项目里录下的两段操作（各 1500 步），每一步之后的学习状态都要和原版一致。回放数据只从 `../HanziCards` 读取，不复制到这里；找不到时跳过。
- `practice.test.mjs`：生成的每道题恰好一个正确答案，以及回合、连连看、听写、部件、短文、练习记录。
- `meanings.test.mjs`：每条英文含义都对得上字卡，多音字的每个读音各有一条。
- `learners.test.mjs`：新增、切换、删除、恢复学习者，不影响其他人的进度。
- `cardData.test.mjs`、`strokeMatcher.test.mjs`：录音和笔画数据齐全、拼读拆分、笔画判断。

## 结构

- `core/`：学习引擎、出题、部件、短文、练习记录、笔画判断，和 Android 版 `core/*.kt` 一一对应，名字相同。
- `ui/dom.js`：一个很小的虚拟 DOM（不用任何第三方库）。界面状态都在 `ui/model.js`（对应 `CardsModel.kt`），改动后 `model.refresh()` 重画。
- `ui/glyph.js`：用笔画数据画楷体字、田字格、笔顺动画、写字板（手指按速度、Apple Pencil 按压感变粗细，Pencil 使用时忽略手掌）、印章。
- `ui/screens/`：各个页面，对应 Android 版 `ui/*.kt`。
- `ui/offline.js`、`sw.js`：离线副本。第一次打开后自动存下笔顺、读音和短文朗读（约 18 MB）；词组录音用到时存，也可在“我的 → 离线使用”一次全部下载。
- `data/`：`tools/build.py` 从 Android 项目复制的数据，不要手改。
- `tools/meanings.txt`：每个字的简单英文含义（`日=sun; day`；多音字按读音分开，`长=grow; chief|long`），只有网页版有。
  要改就改这个文件，再运行 `python3 tools/build.py`。语法词、译音字和量词没有释义。

## 学习者

换人面板里可以加新的学习者（名字最多 12 个字，不能重名），从零开始学；加的人可以删除，Helena 和 Miki 不能删。
每个人的进度各自独立地存在同一个 `progress.json` 里。删除时，这个人的进度单独留一份备份，在“我的 → 恢复备份”里恢复他，不会动其他人；
导入文件时，文件里没有的学习者保持不变。`test/learners.test.mjs` 核对这些操作前后，其他人的进度一个字节都不变。

## 每天提醒导出

网页应用不能自己往 iPad 上写文件，关着的时候也不能运行，所以改成提醒（`ui/export.js`）：每天第一次学完时弹一次窗口；
上次导出之后又学过东西、还没导出时，“今天”页顶上有一条提示。点“导出”出现系统的分享面板，文件名是 `progress-日期.json`；
关掉分享面板不算导出。“我的 → 学习进度”里能看到上次导出的日期，也能关掉提醒。

## 初始进度

`progress.json`（和 `index.html` 放在一起）是设备第一次打开时用的进度：本地还没有进度时载入它，之后只用本地进度，不会再被它覆盖。
要换成新的进度，复制一份新的 `progress.json` 过来再发布；已经用过的设备不受影响，要用新进度请在“我的 → 从文件导入”。
注意：这个文件和整个站点一样是公开的。

## 和 Android 版的不同

- 可以增加和删除学习者。写字页可以左右滑动，换到列表里的上一个或下一个字。
- “今日闯关”里没有写字的题（对孩子太难）；要练默写，用“听写本”或写字页的“默写”。
- 没有桌面小组件和每日提醒。
- 没有震动反馈。
- 进度存在 Safari 的本地存储里；从主屏幕打开的网页应用不会被 Safari 自动清理，但在设置里清除网站数据会丢失，记得定期导出备份。
