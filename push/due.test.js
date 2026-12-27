import test from 'node:test';
import assert from 'node:assert/strict';
import { due, localTime } from './due.js';
import { DEFAULTS, medDue } from '../v3/schedule.js';

const day = '2026-12-27', min = t => { const [h, m] = t.split(':'); return h * 60 + +m; };
const run = (time, d = {}) => due({ settings: { ...DEFAULTS, ...d.settings }, walks: d.walks || [], meds: d.meds || [], medlog: d.medlog || [], assign: d.assign || [] }, { day: d.day || day, now: min(time), ms: 1e12 }).map(m => m.key.split('_')[0] + (m.to ? ':' + m.to : ''));
const rotas = { nessi: { 0: { evening: 'ענבר' } } }; // 27.12.2026 הוא יום ראשון
const med = { id: 'm', name: 'כדור', times: ['22:00'], repeat: 'daily', start: '2026-12-01' };

test('תור: 10 דקות לפני, רק לתורן', () => { assert.deepEqual(run('18:49', { settings: { rotas } }), []); assert.deepEqual(run('18:50', { settings: { rotas } }), ['turn:ענבר']); });
test('טיול שלא נרשם: לכולם, 45 דקות אחרי', () => assert.deepEqual(run('19:45', { settings: { rotas } }), ['turn:ענבר', 'late']));
test('טיול שנרשם או שעכשיו בחוץ', () => { const w = { id: 'w', day, slot: 'evening', start: 1, end: 2 }; assert.deepEqual(run('19:45', { walks: [w] }), []); assert.deepEqual(run('19:45', { walks: [{ ...w, slot: '', end: null }] }), []); });
test('החלפה חד פעמית גוברת על הקבוע', () => assert.deepEqual(run('18:55', { settings: { rotas }, assign: [{ id: `${day}_evening`, member: 'גילי', by: 'הילה', at: 0 }] }), ['turn:גילי']));
test('הודעה על העברת תור', () => assert.deepEqual(run('16:30', { assign: [{ id: `${day}_evening`, member: 'גילי', by: 'הילה', at: 1e12 - 6e4 }] }), ['assign:גילי']));
test('אין הודעה כשלוקחים תור לעצמנו', () => assert.deepEqual(run('16:30', { assign: [{ id: `${day}_evening`, member: 'גילי', by: 'גילי', at: 1e12 }] }), []));
test('תרופה: חוזרת עד 4 שעות או עד שנרשמה', () => {
  const at = (now, medlog = [], d = day) => due({ settings: { ...DEFAULTS, slots: [] }, walks: [], meds: [med], medlog, assign: [] }, { day: d, now: min(now), ms: 1 }).map(m => m.key);
  assert.deepEqual(at('21:59'), []); assert.deepEqual(at('22:00'), [`med_${day}_m_22:00_0`]); assert.deepEqual(at('22:31'), [`med_${day}_m_22:00_1`]);
  assert.deepEqual(at('00:30', [], '2026-12-28'), [`med_${day}_m_22:00_5`]); assert.deepEqual(at('02:00', [], '2026-12-28'), []);
  assert.deepEqual(at('22:31', [{ medId: 'm', day, time: '22:00' }]), []);
});
test('כלב נוסף מ-v2 לא נכנס', () => assert.deepEqual(run('22:05', { settings: { slots: [], dogs: [{ id: 'nessi', name: 'נסי' }, { id: 'x' }] }, meds: [{ ...med, dogId: 'x' }] }), []));
test('תדירויות', () => {
  const m = (repeat, start, x) => ({ repeat, start, ...x });
  assert.ok(medDue(m('monthly', '2026-01-31'), '2026-02-28')); assert.ok(!medDue(m('monthly', '2026-01-31'), '2026-03-30')); assert.ok(medDue(m('weekly', '2026-12-20'), day)); assert.ok(!medDue(m('weekly', '2026-12-21'), day));
  assert.ok(medDue(m('interval', '2026-12-24', { every: 3 }), day)); assert.ok(!medDue(m('daily', '2026-12-28'), day)); assert.ok(!medDue(m('daily', '2026-12-01', { paused: true }), day));
});
test('שעון ישראל, חורף וקיץ', () => { assert.deepEqual([localTime(Date.UTC(2026, 11, 27, 22, 30), 'Asia/Jerusalem')].map(t => [t.day, t.now]), [['2026-12-28', 30]]); assert.equal(localTime(Date.UTC(2026, 6, 1, 4, 0), 'Asia/Jerusalem').now, 420); });
