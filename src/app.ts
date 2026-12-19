import { clock, offset, iso, plan, type Plan, type Member, type Slot, type Mode } from './engine.ts'
import { calendar } from './calendar.ts'
import { examples, team } from './examples.ts'
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const field = (id: string) => $<HTMLInputElement>(id)
const esc = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
const labels = '一二三四五六日'.split('')
const editor = $<HTMLDialogElement>('editor')
const hues = ['#e2dcff', '#c8eee4', '#ffe7bc', '#ffd7df', '#d8e6ff']
let model = plan(team),
  p = model.plan,
  selected = model.ranked[0],
  draft: Member[] = [],
  source = 'team'
const localDate = (s: string) => s.slice(5).replace('-', '/')
const windowLabel = (s: Slot) =>
  clock(s.minute) +
  ' – ' +
  clock((s.minute + p.duration) % 1440) +
  (s.minute + p.duration >= 1440 ? ' ⁺¹' : '')
function save(name: string, type: string, body: string) {
  const link = document.createElement('a')
  link.download = name
  link.href = URL.createObjectURL(new Blob([body], { type }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 2500)
}
function controls() {
  $('title').textContent = p.title
  field('example').value = source
  field('duration').value = String(p.duration)
  field('step').value = String(p.step)
  field('date').value = p.date
  field('mode').value = p.mode
  $('n').textContent = p.people.length + ' 位成员'
  $('total').textContent = model.slots.length + ' 个起点 · 前 4 名'
}
function reset(next: unknown, kind = 'custom') {
  model = plan(next)
  p = model.plan
  selected = model.ranked[0]
  source = kind
  $('notice').hidden = true
  controls()
  draw()
}
function attempt(fn: () => void) {
  try {
    fn()
  } catch (error) {
    controls()
    $('notice').hidden = false
    $('notice').textContent = (error as Error).message
  }
}
function graph() {
  const current = selected.minute / p.step
  const labels = Array.from(
    { length: 12 },
    (_, i) => `<span>${String(2 * i).padStart(2, '0')}</span>`,
  ).join('')
  const cells = model.slots
  const rows = p.people
    .map((person, i) => {
      const line = cells
        .map((s) => {
          const lost = s.local[i].outside
          return `<i class="${lost === 0 ? 'full' : lost === p.duration ? 'away' : 'part'}"></i>`
        })
        .join('')
      const loc = selected.local[i],
        { start, end } = loc
      const city = person.zone.split('/').at(-1)!.replaceAll('_', ' ')
      const date =
        localDate(start.date) + ' 周' + ['日', '一', '二', '三', '四', '五', '六'][start.day % 7]
      const endDate = start.date === end.date ? '' : localDate(end.date) + ' '
      const zone = offset(start.offset) + (start.offset === end.offset ? '' : ' → ' + offset(end.offset))
      return `<div class="chartRow">
 <button class="person" data-id="${i}" title="${esc(person.zone + ' · ' + person.from + ' – ' + person.to)}"><b style="background:${hues[i % hues.length]}">${esc([...person.name][0])}</b><span>${esc(person.name)}<small>${esc(city)} · ${person.from}–${person.to}</small></span></button>
 <div class="track" data-line="${i}">${line}<span class="cursor" style="left:${(current / cells.length) * 100}%"></span></div>
 <div class="local"><div><strong>${clock(start.minute)} → ${endDate}${clock(end.minute)}</strong><small>${date} · ${zone}</small></div>
 <b class="state ${loc.outside ? 'bad' : ''}">${loc.outside ? '班外 ' + loc.outside + '′' : '在班'}</b></div>
 </div>`
    })
    .join('')
  $('chart').innerHTML =
    `<div class="chartRow axis"><span>成员 / 当地班次</span><div class="ticks">${labels}</div><span>当地时间与偏移</span></div>${rows}
 <div class="chartRow slider"><span>UTC　${clock(selected.minute)}</span><input id="scrub" type="range" aria-label="选择 UTC 起点" min="0" max="${cells.length - 1}" value="${current}" step="1"><span>← → 逐格调整</span></div>`
  $('chart').style.setProperty('--count', String(cells.length))
  function at(ev: MouseEvent) {
    const r = (ev.currentTarget as HTMLElement).getBoundingClientRect()
    return cells[
      Math.min(
        cells.length - 1,
        Math.max(0, Math.floor(((ev.clientX - r.left) / r.width) * cells.length)),
      )
    ]
  }
  const hover = (slot: Slot) => {
    $('hover').textContent =
      'UTC ' + windowLabel(slot) + '　·　' + slot.full + ' / ' + p.people.length + ' 全程在班'
  }
  hover(selected)
  document.querySelectorAll<HTMLElement>('.track').forEach((line) => {
    line.onclick = (e) => {
      selected = at(e)
      draw()
    }
    line.onmousemove = (e) => hover(at(e))
    line.onmouseleave = () => hover(selected)
  })
  $('scrub').oninput = () => {
    selected = cells[Number(field('scrub').value)]
    // Keep the actual range input alive while dragging. Update the row values
    // after releasing it so pointer capture and keyboard focus are preserved.
    hover(selected)
    document
      .querySelectorAll<HTMLElement>('.cursor')
      .forEach((el) => (el.style.left = (selected.minute / 1440) * 100 + '%'))
    details()
  }
  $('scrub').onchange = () => {
    draw()
    $('scrub').focus({ preventScroll: true })
  }
  document
    .querySelectorAll<HTMLButtonElement>('.person')
    .forEach((b) => (b.onclick = () => edit(Number(b.dataset.id))))
  const changes = model.changes.flatMap((list, i) =>
    list.map((t) => {
      const hit = selected.local[i].transitions.includes(t)
      return `<div class="transition ${hit ? 'active' : ''}"><b>${esc(p.people[i].name)} · ${t.delta > 0 ? '跳过' : '回拨'} ${Math.abs(t.delta)} 分钟</b>当地 ${localDate(t.after.date)}　${clock(t.before.minute)} → ${clock(t.after.minute)}　${offset(t.before.offset)} → ${offset(t.after.offset)}　${hit ? '所选会议跨越此变化' : ''}</div>`
    }),
  )
  $('dst').innerHTML = changes.join('')
}
function details() {
  const s = selected,
    index = model.ranked.indexOf(s) + 1
  $('rank').textContent = index === 1 ? '★　首选时段' : '当前排名　#' + index
  $('instant').textContent = windowLabel(s)
  $('when').textContent = iso(s.start).slice(0, 10) + '　UTC　/　' + p.duration + ' 分钟'
  $('metrics').innerHTML = [
    [s.shared, '共同在班'],
    [s.worst, '单人最长班外'],
    [s.lost, '班外总人分钟'],
  ]
    .map(([n, l]) => `<div><b>${n}</b><span>${l}</span></div>`)
    .join('')
  $('advice').textContent = s.local.some((row) => row.transitions.length)
    ? '当地时钟发生变化，会议实际经过 ' + p.duration + ' 分钟。'
    : s.lost === 0
      ? '所有成员都可以在工作时段内参会。'
      : '班外时间最多的成员为 ' +
        p.people
          .filter((_, i) => s.local[i].outside === s.worst)
          .map((person) => person.name)
          .join('、') +
        '。'
  $('choices').innerHTML = model.ranked
    .slice(0, 4)
    .map(
      (candidate, i) =>
        `<button aria-pressed="${candidate === s}"><small>0${i + 1}</small><b>${windowLabel(candidate)} UTC</b><div class="push"></div><span>共同 ${candidate.shared}′</span><span>最长班外 ${candidate.worst}′</span></button>`,
    )
    .join('')
  $('choices')
    .querySelectorAll('button')
    .forEach(
      (button, i) =>
        (button.onclick = () => {
          selected = model.ranked[i]
          draw()
          $('choices').querySelectorAll('button')[i].focus({ preventScroll: true })
        }),
    )
  $('prev').toggleAttribute('disabled', s.minute === 0)
  $('next').toggleAttribute('disabled', s === model.slots.at(-1))
}
function draw() {
  graph()
  details()
}
function step(n: number) {
  const next = model.slots[selected.minute / p.step + n]
  if (next) {
    selected = next
    draw()
  }
}
$('prev').onclick = () => step(-1)
$('next').onclick = () => step(1)
$('example').onchange = () =>
  attempt(() => {
    const k = field('example').value as keyof typeof examples
    reset(examples[k], k)
  })
for (const [id, values] of [
  ['duration', [15, 30, 45, 60, 90, 120]],
  ['step', [15, 30, 60]],
] as const) {
  $(id).innerHTML = values.map((n) => `<option value="${n}">${n} 分钟</option>`).join('')
}
for (const id of ['date', 'duration', 'step', 'mode'])
  $(id).onchange = () =>
    attempt(() =>
      reset({
        ...p,
        date: field('date').value,
        duration: Number(field('duration').value),
        step: Number(field('step').value),
        mode: field('mode').value as Mode,
      }),
    )
$('save').onclick = () => save('shiftmosaic.json', 'application/json', JSON.stringify(p, null, 2))
$('ics').onclick = () =>
  attempt(() =>
    save('shiftmosaic-' + p.date + '.ics', 'text/calendar;charset=utf-8', calendar(p, selected)),
  )
$('guide').onclick = () => $<HTMLDialogElement>('help').showModal()
document
  .querySelectorAll<HTMLButtonElement>('.close')
  .forEach((b) => (b.onclick = () => b.closest('dialog')!.close()))
$('import').onclick = () => field('file').click()
field('file').onchange = async () => {
  const file = field('file').files?.[0]
  if (!file) return
  try {
    if (file.size > 100000) throw Error('文件超过 100 KB。')
    const raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()))
    reset(raw)
  } catch (error) {
    attempt(() => {
      throw error
    })
  }
  field('file').value = ''
}
function readDraft() {
  draft = draft.map((_, i) => ({
    name: field('name' + i).value,
    zone: field('zone' + i).value,
    from: field('from' + i).value,
    to: field('to' + i).value,
    days: labels.flatMap((_, d) => (field('day' + i + '-' + d).checked ? [d + 1] : [])),
  }))
}
function rows() {
  $('people').innerHTML = draft
    .map(
      (item, i) => `<section class="member">
 <label>姓名<input id="name${i}" maxlength="36" value="${esc(item.name)}"></label>
 <label>时区<input id="zone${i}" list="zones" maxlength="80" value="${esc(item.zone)}"></label>
 <label>开始<input type="time" id="from${i}" value="${item.from}"></label>
 <label>结束<input type="time" id="to${i}" value="${item.to}"></label>
 <div class="days">${labels.map((s, d) => `<label><input type="checkbox" id="day${i}-${d}" ${item.days.includes(d + 1) ? 'checked' : ''}><span>${s}</span></label>`).join('')}</div>
 <button class="remove" ${draft.length === 1 ? 'disabled' : ''}>移除</button>
 </section>`,
    )
    .join('')
  $('people')
    .querySelectorAll<HTMLButtonElement>('.remove')
    .forEach(
      (button, i) =>
        (button.onclick = () => {
          readDraft()
          draft.splice(i, 1)
          rows()
        }),
    )
  $('add').toggleAttribute('disabled', draft.length >= 10)
}
function edit(i = 0) {
  draft = structuredClone(p.people)
  $('error').textContent = ''
  field('meeting').value = p.title
  rows()
  editor.showModal()
  field('name' + i).focus()
}
$('team').onclick = () => edit()
$('add').onclick = () => {
  readDraft()
  draft.push({ name: '新成员', zone: 'UTC', from: '09:00', to: '17:00', days: [1, 2, 3, 4, 5] })
  rows()
  field('name' + (draft.length - 1)).select()
}
$('apply').onclick = () => {
  readDraft()
  try {
    reset({ ...p, title: field('meeting').value, people: draft })
    editor.close()
  } catch (error) {
    $('error').textContent = (error as Error).message
  }
}
const zones = new Set(['UTC', 'Asia/Kolkata', ...Intl.supportedValuesOf('timeZone')])
$('zones').innerHTML = [...zones].map((z) => '<option value="' + esc(z) + '"></option>').join('')
controls()
draw()
