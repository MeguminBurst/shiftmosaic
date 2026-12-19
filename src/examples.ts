import type { Plan } from './engine.ts'
const weekdays = [1, 2, 3, 4, 5]
export const team: Plan = {
  title: '开源维护者周会',
  date: '2027-04-14',
  duration: 60,
  step: 15,
  mode: 'fair',
  people: [
    { name: 'Nora', zone: 'America/New_York', from: '08:00', to: '16:00', days: weekdays },
    { name: 'Tomás', zone: 'Europe/Lisbon', from: '09:30', to: '18:00', days: weekdays },
    { name: 'Mira', zone: 'Asia/Kolkata', from: '11:00', to: '20:00', days: weekdays },
    { name: '小林', zone: 'Asia/Shanghai', from: '13:00', to: '21:30', days: weekdays },
  ],
}
export const spring: Plan = {
  title: '春季发布值守',
  date: '2027-03-14',
  duration: 60,
  step: 15,
  mode: 'overlap',
  people: [
    { name: 'Noah', zone: 'America/New_York', from: '01:30', to: '03:30', days: [7] },
    { name: 'Naomi', zone: 'America/Los_Angeles', from: '21:00', to: '00:30', days: [6] },
    { name: 'Zoe', zone: 'Europe/London', from: '06:00', to: '10:00', days: [7] },
  ],
}
export const fall: Plan = {
  title: '秋季发布值守',
  date: '2027-11-07',
  duration: 60,
  step: 15,
  mode: 'fair',
  people: [
    { ...spring.people[0], from: '01:00', to: '02:00' },
    { ...spring.people[1], from: '22:30', to: '23:30' },
    { ...spring.people[2], from: '05:30', to: '10:30' },
  ],
}
export const balance: Plan = {
  title: '远程合并评审',
  date: '2027-04-14',
  duration: 60,
  step: 15,
  mode: 'fair',
  people: [
    { ...team.people[0], from: '09:00', to: '17:00' },
    { ...team.people[1], from: '14:00', to: '20:00' },
    { ...team.people[3], from: '11:00', to: '21:00' },
  ],
}
export const examples = { team, spring, fall, balance }
