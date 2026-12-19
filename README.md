# ShiftMosaic

[下载 v0.1.0](https://github.com/MeguminBurst/shiftmosaic/releases/tag/v0.1.0)　·　下载单个 HTML 后可在本地浏览器离线打开。源码与预构建版本包含在 ZIP 文件中。

[中文说明](#中文说明) · [English](#english) · [四份示例方案](examples/) · [MIT](LICENSE)

开源团队跨时区会议规划器。把每位维护者的当地班次排在同一条 UTC 时间轴上，直接看见每个候选窗口给谁带来多少班外时间。

A local-first meeting planner for distributed maintainers. Explore working-hour overlap, compare fairness policies and save a single UTC calendar event.

![四地周会的团队时间轴、当地时间与推荐窗口](docs/preview.jpg)

## 中文说明

下载后用现代浏览器直接打开 [dist/ShiftMosaic.html](dist/ShiftMosaic.html)。无需安装和联网。页面使用中文，内置成员与排班均为虚构示例。点击任意色块，或聚焦时间轴下的滑块后按方向键，逐格对照当地日期、时间与偏移。点击姓名或「编辑团队」修改班次。

### 三分钟演示

| 示例 | 操作与观察 |
| --- | --- |
| 四地周会 | UTC 2027-04-14 的 96 个起点里，12:00、12:15、12:30 均可覆盖四个人的整场 60 分钟会议。 |
| 分担加班 | 从「个人公平优先」切换到「共同时间优先」。两者共同在班均为零。12:30 的最长个人班外为 30 分钟，全队共 90 人分钟。15:45 的最长个人班外为 60 分钟，全队共 60 人分钟。 |
| 春季跳时 | UTC 2027-03-14 06:30 开始。纽约从 01:30 走到 03:30，实际经过 60 分钟。洛杉矶仍使用周六开始的夜班。 |
| 秋季回拨 | UTC 2027-11-07 05:30 开始。纽约两端都读作 01:30，偏移分别为 UTC−04:00 与 UTC−05:00。导出的日历事件从 05:30Z 到 06:30Z。 |

### 命令行

Node.js 24.14+ 可直接运行已打包的 CLI，无需安装依赖。

```sh
node dist/shiftmosaic.mjs examples/team.json --limit=4
node dist/shiftmosaic.mjs examples/spring.json --at=06:30
node dist/shiftmosaic.mjs examples/fall.json --ics > meeting.ics
```

默认输出前五个窗口的 JSON。`--at` 指定网格上的 UTC 起点，`--ics` 导出该起点或首选窗口。错误写入标准错误流，退出码为 1。上述重定向适用于按原始字节保存输出的 shell。旧版 PowerShell 可能改变编码，建议直接用页面下载。

「保存方案」保留输入参数。再次导入时重新计算并选中首选时段。文件须为 UTF-8 JSON，最多 100,000 字节。页面不会持久化排班。分享 JSON 或日历前请确认姓名与班次可以公开。

### 计算约定

- `date` 限 2000–2099 年，表示 **UTC 起始日**。从 00:00 起每隔 `step` 分钟采样一次，步长为 15、30 或 60。`duration` 可选 15、30、45、60、90、120 分钟。会议可跨到次日。最优仅针对这一天的离散网格。
- `people` 支持 1–10 人，每人一个当地班次。`days` 用 1 至 7 表示周一至周日，空数组表示休息。`from` 含起点，`to` 不含终点。结束较早表示跨夜，凌晨归前一天开班。两端相同表示从该时刻到次日同时刻。周末可选，无节假日、请假或忙闲日历数据。
- [计算核心](src/engine.ts) 使用 `Intl.DateTimeFormat.formatToParts` 将每个真实 UTC 分钟映射到 IANA 时区。跳过的墙钟时间没有样本，回拨时同名分钟分别计入。时区规则由 Node 或浏览器提供，规则更新可能影响未来日期。
- 同时区复用分钟投影。各成员在班分钟、距班次中点的归一化距离与全员共同在班分钟均建前缀和。以两个端点相减取得区间指标。共同在班按所有人同时在班的分钟累计，可能分段。偏移变化标记包含恰好落在会议结束时的变化。
- `fair` 依次最小化个人班外最大值、团队班外总和、个人班外平方和，再最大化共同在班分钟。`overlap` 先最大化共同在班，再依次最小化总和、最大值、平方和。两者最终均偏好班次中心，最后按 UTC 起点从早到晚。中心距离按墙钟分钟中点到班次中心的距离除以半班长度，乘 1000 四舍五入，班外计 1000。公平性仅针对本场会议。
- [日历导出](src/calendar.ts) 生成一次性 UTC VEVENT，以 CRLF 分行，按 [RFC 5545 Section 3.1](https://www.rfc-editor.org/rfc/rfc5545.html#section-3.1) 在 75 字节内折行。描述包含成员姓名、时区和当地起止时间。每次生成新 UID，多次导入可能重复。无周期规则、邀请发送或日历同步。

## English

Open [dist/ShiftMosaic.html](dist/ShiftMosaic.html) locally in a modern browser. The interface is in Chinese. Alternatively run the Node commands above with any [example](examples/). Change `people` to set IANA zones, local `HH:MM` shifts and ISO weekdays (Monday = 1). Overnight shifts belong to their starting weekday. Equal endpoints mean a full local day.

Choose `fair` to limit the largest individual burden first or `overlap` to prioritize minutes when everyone is working. Starts are sampled every 15, 30 or 60 minutes within a UTC date. Work coverage is evaluated minute by minute across clock changes, using the runtime's time-zone database. ICS export contains one UTC event and participant details. New exports get distinct UIDs. Importing multiple copies may create duplicates. No calendar lookup, recurring events or invitations.

## Development

Use Node 24.14+ and a locally installed Chrome or Chromium. Set `CHROME_PATH` if needed.

```sh
npm ci
npm run verify
npm run format:check
```

Verification type-checks and rebuilds both targets, compares prefix sums against 2,016 windows from 36 seeded UTC schedules, checks DST and CLI behavior, then runs an offline Chromium session at five viewport widths. Set `UPDATE_PREVIEW=1` during browser tests to refresh the screenshot.
