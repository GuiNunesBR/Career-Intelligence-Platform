import assert from 'assert';
import {
  calculateNextRun,
  formatExecutionWindow,
  resolveValidTimeZone,
} from '../server/services/automation.service.js';
import { authService, automationService, queueService } from '../server/container.js';

export async function runAutomationTests(): Promise<void> {
  console.log('  [TEST SUITE] Recurring UserAutomations & Timezone Scheduler');

  const regA = await authService.register(`alex_${Date.now()}@test.com`, 'Alex Costa', 'Pass123456!');
  const userA = regA.user.id;
  const regB = await authService.register(`mariana_${Date.now()}@test.com`, 'Mariana Silva', 'Pass123456!');
  const userB = regB.user.id;

  // 1. Exact Daily Calculation in America/Sao_Paulo (UTC-3)
  // 2026-09-25T01:00:00Z is 2026-09-24 22:00 in America/Sao_Paulo (Thursday).
  const baseDate = new Date('2026-09-25T01:00:00.000Z');
  const dailySaoPaulo = {
    frequency: 'daily' as const,
    time: '03:00',
    timezone: 'America/Sao_Paulo',
  };
  assert.strictEqual(
    calculateNextRun(dailySaoPaulo, baseDate),
    '2026-09-25T06:00:00.000Z',
    '03:00 America/Sao_Paulo must map to 06:00Z on 2026-09-25'
  );

  // Same base instant, scheduled for 23:00 America/Sao_Paulo -> still later today (2026-09-24 23:00 SP = 2026-09-25T02:00:00Z)
  assert.strictEqual(
    calculateNextRun({ frequency: 'daily', time: '23:00', timezone: 'America/Sao_Paulo' }, baseDate),
    '2026-09-25T02:00:00.000Z',
    '23:00 America/Sao_Paulo should fire later on the same local day (02:00Z)'
  );

  // Exact Daily Calculation in UTC
  assert.strictEqual(
    calculateNextRun({ frequency: 'daily', time: '03:00', timezone: 'UTC' }, baseDate),
    '2026-09-25T03:00:00.000Z',
    '03:00 UTC must map to 03:00Z'
  );
  console.log('    ✓ Daily nextRunAt honors IANA timezone offsets and local day boundaries');

  // 2. Exact Weekly Calculation in America/New_York (EDT = UTC-4 in September)
  // 2026-09-25T01:00:00Z is Thu 2026-09-24 21:00 EDT; next Sunday 23:00 EDT is 2026-09-27 23:00 EDT = 2026-09-28T03:00:00Z
  const weeklyNewYork = {
    frequency: 'weekly' as const,
    dayOfWeek: 0, // Sunday
    time: '23:00',
    timezone: 'America/New_York',
  };
  assert.strictEqual(
    calculateNextRun(weeklyNewYork, baseDate),
    '2026-09-28T03:00:00.000Z',
    'Weekly Sunday 23:00 America/New_York (EDT) must map to 2026-09-28T03:00:00.000Z'
  );

  // Year rollover in America/Sao_Paulo: 2026-12-31 23:30 SP = 2027-01-01T02:30:00Z
  const yearEndUtc = new Date('2027-01-01T02:30:00.000Z');
  assert.strictEqual(
    calculateNextRun({ frequency: 'daily', time: '00:30', timezone: 'America/Sao_Paulo' }, yearEndUtc),
    '2027-01-01T03:30:00.000Z',
    'Year rollover in America/Sao_Paulo must schedule 2027-01-01 00:30 SP (03:30Z)'
  );
  console.log('    ✓ Weekly nextRunAt and year rollover honor target timezone');

  // 3. Execution window respects timezone and invalid timezone falls back safely to UTC
  assert.strictEqual(formatExecutionWindow(baseDate, 'America/Sao_Paulo'), '2026-09-24');
  assert.strictEqual(formatExecutionWindow(baseDate, 'UTC'), '2026-09-25');
  assert.strictEqual(resolveValidTimeZone('Invalid/Timezone'), 'UTC');
  console.log('    ✓ Execution window uses automation timezone and safely handles invalid zones');

  // 4. Independent User Automations
  const autoA = await automationService.createAutomation(userA, {
    type: 'nightly_fit_analysis',
    enabled: true,
    schedule: dailySaoPaulo,
  });

  const autoB = await automationService.createAutomation(userB, {
    type: 'evidence_audit',
    enabled: false,
    schedule: weeklyNewYork,
  });

  assert.strictEqual(autoA.userId, userA);
  assert.strictEqual(autoB.userId, userB);
  assert.strictEqual(autoA.enabled, true);
  assert.strictEqual(autoB.enabled, false);
  console.log('    ✓ Two users configure distinct independent automation schedules');

  // 5. Update & Toggle Automation
  const toggledB = await automationService.updateAutomation(userB, autoB.id, { enabled: true });
  assert.strictEqual(toggledB.enabled, true);
  console.log('    ✓ Automation state toggled');

  // 6. Trigger Automation & Check Idempotency Key
  const triggered = await automationService.triggerAutomation(userA, autoA.id);
  assert.ok(triggered.lastRunAt);

  const jobsA = await queueService.getJobs(userA);
  const matchedJob = jobsA.find((j) => j.automationId === autoA.id);
  assert.ok(matchedJob, 'Triggering automation must create background job in user queue');
  assert.ok(matchedJob?.idempotencyKey?.includes(autoA.id), 'Job must have deterministic idempotencyKey');
  console.log('    ✓ Triggering automation generates job with deterministic idempotency key');

  // Clean up
  await automationService.deleteAutomation(userA, autoA.id);
  await automationService.deleteAutomation(userB, autoB.id);
}
