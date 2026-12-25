import { weekChanges } from './PlanChange';

const session = (minutes, id = 's1') => ({ id, day: 'tue', template: 'bike_z2', params: { durationMin: minutes }, rendered: { name: 'Grundlage', date: '2026-10-20', durationMin: minutes } });

test('week changes are listed for replanning proposals without server lines', () => {
  const before = { sessions: [session(90), { ...session(60, 's2'), day: 'thu', rendered: { name: 'Sweetspot', durationMin: 60 } }] };
  const after = { sessions: [{ ...session(90), day: 'sat' }, { ...session(30, 's3'), rendered: { name: 'Regeneration', durationMin: 30 } }] };
  expect(weekChanges(before, after)).toEqual(['Grundlage: Di → Sa', 'Di + Regeneration (30 min)', 'Do Sweetspot entfällt']);
});
