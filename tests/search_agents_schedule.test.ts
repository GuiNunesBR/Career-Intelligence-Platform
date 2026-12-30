import assert from 'assert';
import http from 'http';
import { eq, inArray } from 'drizzle-orm';
import { app } from '../server/app.js';
import { db } from '../server/db/index.js';
import * as schema from '../server/db/schema.js';
import { scheduler } from '../server/scheduler/scheduler.js';
import { DEFAULT_PLAN } from '../src/shared/searchPlan.js';

export async function runSearchAgentsScheduleTests(): Promise<void> {
  console.log('  [TEST SUITE] Scheduled Search Agents & Search Agent API Isolation');

  const emailA = `sched_agent_a_${Date.now()}@test.com`;
  const emailB = `sched_agent_b_${Date.now()}@test.com`;

  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, () => resolve());
  });
  const port = (server.address() as any).port;
  const baseUrl = `http://localhost:${port}/api`;

  try {
    // 1. Unauthenticated requests must return 401
    const unauthPut = await fetch(`${baseUrl}/search-agents/agent_fake`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ frequency: '1h' }),
    });
    assert.strictEqual(unauthPut.status, 401, 'Unauthenticated PUT /search-agents/:id must return 401');

    const unauthDel = await fetch(`${baseUrl}/search-agents/agent_fake`, {
      method: 'DELETE',
    });
    assert.strictEqual(unauthDel.status, 401, 'Unauthenticated DELETE /search-agents/:id must return 401');
    console.log('    ✓ Unauthenticated search-agents mutations rejected with 401');

    // 2. Register User A and User B
    const regARes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailA, name: 'Scheduler User A', password: 'Password123!' }),
    });
    assert.strictEqual(regARes.status, 201);
    const regAData = await regARes.json();
    const tokenA = regAData.session.token as string;

    const regBRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailB, name: 'Scheduler User B', password: 'Password123!' }),
    });
    assert.strictEqual(regBRes.status, 201);
    const regBData = await regBRes.json();
    const tokenB = regBData.session.token as string;

    // 3. User A creates one scheduled (1h) search agent and one manual search agent
    const plan = {
      ...DEFAULT_PLAN,
      terms: ['Product Manager', 'Technical Product Manager'],
    };

    const createSchedRes = await fetch(`${baseUrl}/search-agents`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'PM Hourly Search',
        prompt: 'Vagas de Product Manager remoto',
        plan,
        frequency: '1h',
      }),
    });
    assert.strictEqual(createSchedRes.status, 200);
    const { agent: scheduledAgent } = await createSchedRes.json();
    assert.strictEqual(scheduledAgent.frequency, '1h');
    assert.strictEqual(scheduledAgent.isActive, true);

    const createManualRes = await fetch(`${baseUrl}/search-agents`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'PM Manual Search',
        plan,
        frequency: 'manual',
      }),
    });
    assert.strictEqual(createManualRes.status, 200);
    const { agent: manualAgent } = await createManualRes.json();
    assert.strictEqual(manualAgent.frequency, 'manual');
    console.log('    ✓ Created scheduled (1h) and manual search agents');

    // 4. Cross-user PUT and DELETE return 404
    const crossPut = await fetch(`${baseUrl}/search-agents/${scheduledAgent.id}`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${tokenB}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ frequency: 'daily', isActive: false }),
    });
    assert.strictEqual(crossPut.status, 404, 'Cross-user PUT /search-agents/:id must return 404');

    const crossDel = await fetch(`${baseUrl}/search-agents/${scheduledAgent.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.strictEqual(crossDel.status, 404, 'Cross-user DELETE /search-agents/:id must return 404');
    console.log('    ✓ Cross-user PUT and DELETE isolated with 404');

    // 5. Scheduler enqueues due scheduled agent and skips manual agent
    const t0 = new Date('2026-10-10T12:00:00.000Z');
    const firstEnqueued = await scheduler.checkScheduledSearchAgents(t0);
    assert.strictEqual(firstEnqueued, 1, 'Expected 1 scheduled search agent to be enqueued');

    const bgRes1 = await fetch(`${baseUrl}/background-jobs`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const { backgroundJobs: bgJobs1 } = await bgRes1.json();
    const searchJobs1 = bgJobs1.filter((j: any) => j.jobType === 'job_search_agent');
    assert.strictEqual(searchJobs1.length, 1);
    assert.strictEqual(searchJobs1[0].payload?.searchAgentId, scheduledAgent.id);
    assert.strictEqual(searchJobs1[0].payload?.automated, true);
    assert.notStrictEqual(searchJobs1[0].payload?.searchAgentId, manualAgent.id);
    console.log('    ✓ Scheduler enqueued scheduled search agent and ignored manual agent');

    // 6. Calling scheduler again before interval elapses enqueues 0
    const immediateRepeat = await scheduler.checkScheduledSearchAgents(
      new Date('2026-10-10T12:15:00.000Z')
    );
    assert.strictEqual(immediateRepeat, 0, 'Should not re-enqueue before interval elapses');

    // 7. Even after interval elapses, active queued/running search blocks overlapping run
    const t1 = new Date('2026-10-10T13:30:00.000Z');
    const blockedByActive = await scheduler.checkScheduledSearchAgents(t1);
    assert.strictEqual(blockedByActive, 0, 'Should not overlap while previous search job is still queued');
    console.log('    ✓ Interval and active-search overlap guards prevent duplicate runs');

    // 8. Cancel first job -> next scheduler tick after interval enqueues a new run
    const cancelRes = await fetch(`${baseUrl}/worker/cancel/${searchJobs1[0].id}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(cancelRes.status, 200);

    const secondEnqueued = await scheduler.checkScheduledSearchAgents(t1);
    assert.strictEqual(secondEnqueued, 1, 'Should enqueue next run once previous run is no longer active');

    // 9. Pause agent via PUT /api/search-agents/:id -> scheduler skips it even when due
    const pauseRes = await fetch(`${baseUrl}/search-agents/${scheduledAgent.id}`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ isActive: false, frequency: '3h' }),
    });
    assert.strictEqual(pauseRes.status, 200);
    const { agent: pausedAgent } = await pauseRes.json();
    assert.strictEqual(pausedAgent.isActive, false);
    assert.strictEqual(pausedAgent.frequency, '3h');

    const bgRes2 = await fetch(`${baseUrl}/background-jobs`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const { backgroundJobs: bgJobs2 } = await bgRes2.json();
    for (const j of bgJobs2) {
      if (j.status === 'queued' || j.status === 'running') {
        await fetch(`${baseUrl}/worker/cancel/${j.id}`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${tokenA}` },
        });
      }
    }

    const t2 = new Date('2026-10-10T18:00:00.000Z');
    const pausedEnqueued = await scheduler.checkScheduledSearchAgents(t2);
    assert.strictEqual(pausedEnqueued, 0, 'Inactive search agent must not be enqueued');
    console.log('    ✓ Updating frequency and pausing agent via PUT /api/search-agents/:id respected by scheduler');
  } finally {
    await db.delete(schema.users).where(inArray(schema.users.email, [emailA, emailB]));
    server.close();
  }
}
