// src/cli.ts
import { readFileSync, statSync } from "node:fs";

// src/examples.ts
var weekdays = [1, 2, 3, 4, 5];
var team = {
  title: "开源维护者周会",
  date: "2027-04-14",
  duration: 60,
  step: 15,
  mode: "fair",
  people: [
    { name: "Nora", zone: "America/New_York", from: "08:00", to: "16:00", days: weekdays },
    { name: "Tomás", zone: "Europe/Lisbon", from: "09:30", to: "18:00", days: weekdays },
    { name: "Mira", zone: "Asia/Kolkata", from: "11:00", to: "20:00", days: weekdays },
    { name: "小林", zone: "Asia/Shanghai", from: "13:00", to: "21:30", days: weekdays }
  ]
};
var spring = {
  title: "春季发布值守",
  date: "2027-03-14",
  duration: 60,
  step: 15,
  mode: "overlap",
  people: [
    { name: "Noah", zone: "America/New_York", from: "01:30", to: "03:30", days: [7] },
    { name: "Naomi", zone: "America/Los_Angeles", from: "21:00", to: "00:30", days: [6] },
    { name: "Zoe", zone: "Europe/London", from: "06:00", to: "10:00", days: [7] }
  ]
};
var fall = {
  title: "秋季发布值守",
  date: "2027-11-07",
  duration: 60,
  step: 15,
  mode: "fair",
  people: [
    { ...spring.people[0], from: "01:00", to: "02:00" },
    { ...spring.people[1], from: "22:30", to: "23:30" },
    { ...spring.people[2], from: "05:30", to: "10:30" }
  ]
};
var balance = {
  title: "远程合并评审",
  date: "2027-04-14",
  duration: 60,
  step: 15,
  mode: "fair",
  people: [
    { ...team.people[0], from: "09:00", to: "17:00" },
    { ...team.people[1], from: "14:00", to: "20:00" },
    { ...team.people[3], from: "11:00", to: "21:00" }
  ]
};

// src/engine.ts
var pad = (n) => String(n).padStart(2, "0");
var clock = (n) => pad(Math.floor(n / 60)) + ":" + pad(n % 60);
var offset = (n) => "UTC" + (n < 0 ? "−" : "+") + clock(Math.abs(n));
var iso = (ms) => new Date(ms).toISOString().slice(0, 16) + "Z";
var MIN = 6e4;
function readClock(s) {
  if (typeof s !== "string" || !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(s))
    throw Error("时间须采用 HH:MM 格式。");
  return Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
}
function label(v, k, max) {
  if (typeof v !== "string" || !v.trim() || v.length > max || /[\u0000-\u001F\u007F]/u.test(v))
    throw Error(k + "须为 1 到 " + max + " 个字符的单行文本。");
  return v.trim();
}
function formatter(zone) {
  if (!/^[A-Za-z0-9_+-]+(?:\/[A-Za-z0-9_+-]+)*$/.test(zone) || /^[+-]/.test(zone))
    throw Error("需要 IANA 时区名称。");
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      calendar: "iso8601",
      numberingSystem: "latn",
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch {
    throw Error("运行环境无法识别时区 " + zone);
  }
}
function validate(raw) {
  const p = raw;
  if (typeof p?.date !== "string" || !/^20\d\d-\d\d-\d\d$/.test(p.date) || !Number.isFinite(Date.parse(p.date)) || new Date(p.date).toISOString().slice(0, 10) !== p.date)
    throw Error("请选择 2000 到 2099 年的有效日期。");
  if (![15, 30, 45, 60, 90, 120].includes(p.duration) || ![15, 30, 60].includes(p.step))
    throw Error("不支持的时长或采样步长。");
  if (!["fair", "overlap"].includes(p.mode)) throw Error("未知的排序方式。");
  if (!Array.isArray(p.people) || p.people.length < 1 || p.people.length > 10)
    throw Error("支持 1 到 10 名参与者。");
  const people = p.people.map((m, i) => {
    const name = label(m?.name, "成员 " + (i + 1) + " 的姓名", 36), zone = label(m.zone, "时区", 80);
    formatter(zone);
    readClock(m.from);
    readClock(m.to);
    if (!Array.isArray(m.days) || m.days.length > 7 || new Set(m.days).size !== m.days.length || m.days.some((d) => !Number.isInteger(d) || d < 1 || d > 7))
      throw Error("工作日用 1 至 7 的不重复整数表示。");
    return { name, zone, from: m.from, to: m.to, days: [...m.days] };
  });
  return {
    title: label(p.title, "会议名称", 100),
    date: p.date,
    duration: p.duration,
    step: p.step,
    mode: p.mode,
    people
  };
}
function wallAt(ms, fmt) {
  const fields = {};
  for (const part of fmt.formatToParts(ms)) if (part.type !== "literal") fields[part.type] = part.value;
  const date = fields.year + "-" + fields.month + "-" + fields.day;
  const midnight = Date.UTC(+fields.year, +fields.month - 1, +fields.day);
  const minute = Number(fields.hour) % 24 * 60 + Number(fields.minute);
  return {
    date,
    minute,
    day: new Date(midnight).getUTCDay() || 7,
    offset: (midnight - ms) / MIN + minute
  };
}
function availability(w, from, to, days) {
  const length = (to - from + 1440) % 1440 || 1440;
  const elapsed = (w.minute - from + 1440) % 1440;
  const weekday = w.minute < from ? w.day === 1 ? 7 : w.day - 1 : w.day;
  const active = elapsed < length && days.has(weekday);
  const edge = active ? Math.round(1e3 * Math.abs(2 * elapsed + 1 - length) / length) : 1e3;
  return { active, edge };
}
function prefix(values) {
  const result = [0];
  for (const v of values) result.push(result.at(-1) + v);
  return result;
}
function rank(a, b, mode) {
  const priority = mode === "fair" ? a.worst - b.worst || a.lost - b.lost || a.squared - b.squared || b.shared - a.shared : b.shared - a.shared || a.lost - b.lost || a.worst - b.worst || a.squared - b.squared;
  return priority || a.middle - b.middle || a.minute - b.minute;
}
function plan(raw) {
  const p = validate(raw), origin = Date.parse(p.date + "T00:00:00Z");
  const span = 1440 - p.step + p.duration;
  const walls = /* @__PURE__ */ new Map();
  const changes = [];
  const profiles = p.people.map((person) => {
    const from = readClock(person.from), to = readClock(person.to), days = new Set(person.days);
    if (!walls.has(person.zone)) {
      const fmt = formatter(person.zone);
      walls.set(
        person.zone,
        Array.from({ length: span + 1 }, (_, i) => wallAt(origin + i * MIN, fmt))
      );
    }
    const readings = walls.get(person.zone);
    const events = [];
    const free = [], margin = [];
    readings.forEach((value, t) => {
      if (t && value.offset !== readings[t - 1].offset)
        events.push({
          at: t,
          before: readings[t - 1],
          after: value,
          delta: value.offset - readings[t - 1].offset
        });
      const state = availability(value, from, to, days);
      free.push(Number(state.active));
      margin.push(state.edge);
    });
    changes.push(events);
    return { readings, free, available: prefix(free), margin: prefix(margin), events };
  });
  const common = prefix(
    Array.from({ length: span }, (_, i) => Number(profiles.every((row) => row.free[i])))
  );
  const slots = [];
  for (let t = 0; t < 1440; t += p.step) {
    const end = t + p.duration;
    let middle = 0;
    const local = profiles.map(({ readings, available, margin, events }) => {
      middle += margin[end] - margin[t];
      return {
        start: readings[t],
        end: readings[end],
        outside: p.duration - (available[end] - available[t]),
        transitions: events.filter((e) => t < e.at && e.at <= end)
      };
    });
    const lost = local.reduce((s, m) => s + m.outside, 0);
    const worst = Math.max(...local.map((m) => m.outside));
    const squared = local.reduce((s, m) => s + m.outside ** 2, 0);
    const full = local.filter((m) => !m.outside).length;
    slots.push({
      minute: t,
      start: origin + t * MIN,
      end: origin + end * MIN,
      local,
      full,
      lost,
      worst,
      squared,
      middle,
      shared: common[end] - common[t]
    });
  }
  return { plan: p, slots, ranked: [...slots].sort((a, b) => rank(a, b, p.mode)), changes };
}

// src/calendar.ts
var stamp = (ms) => new Date(ms).toISOString().slice(0, 19).replaceAll("-", "").replaceAll(":", "") + "Z";
var escapeText = (text) => text.replaceAll("\\", "\\\\").replace(/\r\n?|\n/g, "\\n").replace(/[,;]/g, "\\$&");
function fold(line) {
  const encoder = new TextEncoder();
  let width = 0, result = "";
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    if (width + size > 75) {
      result += "\r\n ";
      width = 1;
    }
    result += ch;
    width += size;
  }
  return result;
}
function calendar(config, slot) {
  const description = config.people.map((p, i) => {
    const { start, end, outside } = slot.local[i];
    return `${p.name} · ${p.zone} · ${start.date} ${clock(start.minute)} ${offset(start.offset)} → ${end.date} ${clock(end.minute)} ${offset(end.offset)} · ${outside} min outside shift`;
  }).join("\n");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ShiftMosaic//Meeting Planner 0.1//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    "UID:" + crypto.randomUUID() + "@shiftmosaic.invalid",
    "DTSTAMP:" + stamp(Date.now()),
    "DTSTART:" + stamp(slot.start),
    "DTEND:" + stamp(slot.end),
    "SUMMARY:" + escapeText(config.title),
    "DESCRIPTION:" + escapeText(description),
    "END:VEVENT",
    "END:VCALENDAR"
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

// src/cli.ts
function run() {
  let input = team, wantsICS = false, at, count = 5, file = "";
  for (const arg of process.argv.slice(2)) {
    if (arg === "--help") {
      console.log("node dist/shiftmosaic.mjs [plan.json] [--at=HH:MM] [--limit=5] [--ics]");
      return;
    }
    if (arg === "--ics") wantsICS = true;
    else if (arg.startsWith("--at=")) at = readClock(arg.slice(5));
    else if (arg.startsWith("--limit=")) {
      count = Number(arg.slice(8));
      if (!Number.isInteger(count) || count < 1 || count > 96) throw Error("结果上限须为 1 到 96。");
    } else if (!arg.startsWith("-") && !file) file = arg;
    else throw Error("未知参数。使用 --help 查看帮助。");
  }
  if (file) {
    const meta = statSync(file);
    if (!meta.isFile() || meta.size > 1e5) throw Error("需要 100 KB 以内的方案文件。");
    input = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(file)));
  }
  const model = plan(input), { ranked, plan: p } = model;
  const slot = at === void 0 ? ranked[0] : model.slots.find((s) => s.minute === at);
  if (!slot) throw Error("选择的 UTC 时刻不符合步长。");
  if (wantsICS) {
    process.stdout.write(calendar(p, slot));
    return;
  }
  const slots = (at === void 0 ? ranked.slice(0, count) : [slot]).map((s) => ({
    rank: ranked.indexOf(s) + 1,
    start: iso(s.start),
    end: iso(s.end),
    sharedMinutes: s.shared,
    fullyInShift: s.full,
    worstOutsideMinutes: s.worst,
    totalOutsideMinutes: s.lost,
    participants: s.local.map((m, i) => ({
      name: p.people[i].name,
      zone: p.people[i].zone,
      start: m.start.date + " " + clock(m.start.minute) + " " + offset(m.start.offset),
      end: m.end.date + " " + clock(m.end.minute) + " " + offset(m.end.offset),
      outside: m.outside,
      offsetChanges: m.transitions.map((e) => e.delta)
    }))
  }));
  console.log(JSON.stringify({ plan: p, candidates: ranked.length, slots }, null, 2));
}
try {
  run();
} catch (e) {
  process.stderr.write(e.message.replace(/[\p{Cc}\p{Cf}]/gu, " ") + "\n");
  process.exitCode = 1;
}
