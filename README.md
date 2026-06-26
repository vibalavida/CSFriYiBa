# CSFriYiBa

CS 弗一把？

## 当前实现

- 后端提供本地题库读取接口
- 前端支持搜索建议、随机题目、历史猜测、数值方向提示
- 读取本项目 `data/players.json`

## 前置操作
- 如需更新数据库，请放置 HLTV 最新首页的 HTML 文件到：
  - `.\data\Counter-Strike Player statistics database _ HLTV.org.html`
  - `.\data\top_bro_player\***.html` （TOP 哥榜单）
  - `.\data\major_player\***.html` （major大王）
再跑如下命令更新，请看“生成选手数据”。

## 运行方式

```bash
cd ./CSFriYiBa
npm start
```

默认地址：

- `http://127.0.0.1:3010`

## 生成选手数据

- 先从 HLTV 下载最新的总表 HTML，并放到：
  - `.\data\Counter-Strike Player statistics database _ HLTV.org.html`
  - `.\data\top_bro_player\***.html` （最近三个月 Top50 选手榜单 HTML）
- 然后运行：

```bash
cd ./CSFriYiBa
npm run build:players
npm run build:players:retry-invalid # 重试所有选手中的失败数据
npm run build:top-bro-pool  # 更新 TOP 哥榜单
npm run build:major-pool  # 更新 major大王
```

- 如果你的 HTML 文件名不同，也可以直接指定路径：

```bash
cd ./CSFriYiBa
node buildPlayersFromHltvHtml.js "Counter-Strike Player statistics database _ HLTV.org.html"
```

- 这个脚本会分两步：
  - 第一步：从你下载的总表 HTML 中提取 `选手 / 国家 / 战队 / 选手链接`
  - 第二步：自动打开本机 Edge/Chrome，通过浏览器逐个读取 HLTV 玩家详情页，补齐 `年龄 / 角色 / Major 数`
- 最终输出文件：
  - `.\data\players.json`

## 更新 TOP 哥榜单

- 把最近三个月 Top50 选手榜单 HTML 放到：
  - `.\data\top_bro_player\`
- 然后运行：

```bash
cd ./CSFriYiBa
npm run build:top-bro-pool
```

- 这条命令会生成：
  - `.\data\top_bro_pool.json`
- 当前脚本会：
  - 从 `top_bro_player` 里的 HTML 提取 Top50 选手名单
  - 如果存在 `.\data\top_bro_team\` 下的战队榜单 HTML，也会一并提取战队名单
  - 如果暂时没有战队 HTML，就继续使用内置的 Top30 战队兜底名单
- 生成完成后，重启服务即可让设置里的 `TOP哥榜单` 题库使用最新配置

## 更新 major大王

- 把参与过 Major 的选手榜单 HTML 放到：
  - `.\data\major_player\`
- 然后运行：

```bash
cd ./CSFriYiBa
npm run build:major-pool
```

- 这条命令会生成：
  - `.\data\major_pool.json`
- 服务端会基于总榜 `players.json`，按 `major_pool.json` 中的选手名单筛选 `major大王` 题库。
- 如果暂时没有生成 `major_pool.json`，服务端会兜底使用 `majors > 0` 筛选。
- 生成完成后，重启服务即可让设置里的 `major大王` 题库使用最新配置。

## 字段来源

- `选手`：来自下载的 HLTV 总表 HTML
- `国家`：来自下载的 HLTV 总表 HTML 中的国旗 `alt`
- `战队`：来自下载的 HLTV 总表 HTML
- `年龄`：来自每个 HLTV 玩家详情页
- `角色`：来自每个 HLTV 玩家详情页中的 `Sniping` 信息，规则是：
  - `> 60` 判定为 `AWPer`
  - 否则判定为 `Rifler`
- `Major 数`：来自每个 HLTV 玩家详情页中的 `x Major winner`

## 注意事项

- HLTV 会拦截脚本直接请求玩家详情页，所以这版脚本改成了“浏览器辅助模式”，不再直接用 HTTP 抓取详情页
- 第一次运行时，脚本会自动打开一个专用的 Edge/Chrome 窗口
- 如果 HLTV 显示安全验证，请在这个浏览器窗口里先完成验证，然后保持窗口不要关闭，脚本会继续自动处理剩余选手
- 浏览器 profile 会保存在：
  - `d:\AIChat\cs_pro_guess\CSFriYiBa\.browser-profile\hltv-build`
- 后续再次运行时，会尽量复用这个浏览器会话，减少重复验证
- 某些选手如果详情页抓取失败，会保留：
  - `age: null`
  - `role: "Unknown"`
  - `majors: 0`

## 可继续扩展

- 增加难度模式，例如只抽 Top 30 / Top 100
- 增加多语言和移动端适配
- 把题库缓存到本地文件，减少每次启动时的接口请求