import assert from 'assert';
import {
  authService,
  queueService,
  jobQueueRepository,
  jobService,
  analysisRepository,
} from '../server/container.js';
import { BackgroundWorker } from '../server/worker.js';
import type { FitAnalysis, TailoredCV } from '../src/shared/types.js';

function fakeAnalysis(userId: string, jobId: string): FitAnalysis {
  return {
    id: `fit_${Date.now()}_${jobId}`,
    userId,
    jobId,
    overallSummary: 'Strong match on test automation.',
    dimensions: {
      overallFit: 86,
      functionalFit: 88,
      domainFit: 80,
      technicalFit: 90,
      seniorityScopeFit: 85,
      leadershipFit: null,
      stakeholderFit: null,
      languageFit: null,
      evidenceStrength: 85,
      transferability: 80,
    },
    evidenceMatrix: [],
    strongMatches: ['Playwright automation'],
    transferableExperiences: [],
    domainGaps: [],
    missingEvidence: [],
    recommendedCvFocus: ['Highlight E2E test suites'],
    createdAt: new Date().toISOString(),
  };
}

export async function runQueueTests(): Promise<void> {
  console.log('  [TEST SUITE] Job Queue Lifecycle, Worker Handlers & Recovery');

  const regResult = await authService.register(`alex_${Date.now()}@test.com`, 'Alex Costa', 'Pass123456!');
  const userId = regResult.user.id;
  const customKey = `test_idempotency_${Date.now()}`;

  // 1. Create Job with custom Idempotency Key
  const job1 = await queueService.enqueueJob(userId, 'evidence_audit', { test: true }, undefined, customKey);
  assert.ok(job1.id);
  assert.strictEqual(job1.status, 'queued');
  assert.strictEqual(job1.idempotencyKey, customKey);
  console.log('    ✓ Job created with queued state and idempotency key');

  // 2. Duplicate Enqueue with same Idempotency Key (Deduplication)
  const job2 = await queueService.enqueueJob(userId, 'evidence_audit', { test: true }, undefined, customKey);
  assert.strictEqual(job2.id, job1.id, 'Idempotent enqueue must return existing job without duplicating');
  console.log('    ✓ Duplicate enqueue blocked by deterministic idempotency key');

  // 3. Cancel Queued Job
  const cancelled = await queueService.cancelJob(userId, job1.id);
  assert.strictEqual(cancelled.status, 'cancelled');
  assert.ok(cancelled.logs.some((l) => l.includes('cancelled')));
  console.log('    ✓ Queued job explicitly cancelled');

  // 4. Retry Job
  const retried = await queueService.retryJob(userId, job1.id);
  assert.strictEqual(retried.status, 'queued');
  assert.strictEqual(retried.retryCount, 1);
  assert.strictEqual(retried.attempt, 2);
  console.log('    ✓ Job retry increments attempt and re-queues');

  // 5. Max Retries Enforced
  let current = retried;
  for (let i = 0; i < 3; i++) {
    current = await queueService.retryJob(userId, current.id);
  }
  assert.ok((current.attempt || 1) >= 4);
  console.log('    ✓ Retry attempt counter properly updated');

  // 6. Worker handlers with mocked AI/tailoring dependencies
  const targetJob = await jobService.createJob(userId, {
    company: 'Acme QA',
    title: 'Senior QA Engineer',
    location: 'Remote',
    seniority: 'Senior',
    employmentType: 'full-time',
    description: 'Lead test automation.',
    requirements: [],
    rawText: 'Lead test automation.',
  });

  const analyzedCalls: string[] = [];
  const tailoredCalls: Array<{ jobId: string; mode: string }> = [];

  const testWorker = new BackgroundWorker({
    analysisService: {
      runFitAnalysis: async (uid: string, jid: string) => {
        analyzedCalls.push(jid);
        const analysis = fakeAnalysis(uid, jid);
        return analysisRepository.saveAnalysis(uid, analysis);
      },
    },
    tailoringService: {
      generateTailoredCV: async (uid: string, jid: string, mode) => {
        tailoredCalls.push({ jobId: jid, mode });
        return {
          id: `cv_mock_${jid}`,
          userId: uid,
          jobId: jid,
          mode,
          headline: 'Senior QA Engineer',
          summary: 'Summary',
          selectedExperiences: [],
          selectedSkills: [],
          selectedProjects: [],
          atsKeywordsMatched: [],
          honestyAuditNotes: [],
          createdAt: new Date().toISOString(),
        } as TailoredCV;
      },
    },
  });

  // 6a. fit_recalculation actually analyzes the target job
  const recalcJob = await queueService.enqueueJob(
    userId,
    'fit_recalculation',
    { jobId: targetJob.id },
    undefined,
    `recalc_${Date.now()}`
  );
  await testWorker.executeJob(recalcJob);
  const recalcSaved = await jobQueueRepository.getJobById(userId, recalcJob.id);
  assert.strictEqual(recalcSaved?.status, 'completed');
  assert.deepStrictEqual(analyzedCalls, [targetJob.id]);
  assert.strictEqual(recalcSaved?.result?.overallFit, 86);
  console.log('    ✓ fit_recalculation runs analysisService.runFitAnalysis for payload.jobId');

  // 6b. nightly_fit_analysis & career_analysis execute real batch analysis instead of no-op
  analyzedCalls.length = 0;
  const autoJob = await queueService.enqueueJob(
    userId,
    'career_analysis',
    { automated: true },
    undefined,
    `career_${Date.now()}`
  );
  await testWorker.executeJob(autoJob);
  const autoSaved = await jobQueueRepository.getJobById(userId, autoJob.id);
  assert.strictEqual(autoSaved?.status, 'completed');
  assert.strictEqual(autoSaved?.result?.jobsProcessed, 1);
  assert.ok(autoSaved?.result?.audit, 'career_analysis must include evidence audit summary');
  assert.deepStrictEqual(analyzedCalls, [targetJob.id]);
  console.log('    ✓ career_analysis runs evidence audit and batch fit analysis');

  // 6c. scheduled_tailor generates CVs for recommended un-tailored jobs
  const tailorJob = await queueService.enqueueJob(
    userId,
    'scheduled_tailor',
    {},
    undefined,
    `tailor_${Date.now()}`
  );
  await testWorker.executeJob(tailorJob);
  const tailorSaved = await jobQueueRepository.getJobById(userId, tailorJob.id);
  assert.strictEqual(tailorSaved?.status, 'completed');
  assert.strictEqual(tailorSaved?.result?.tailoredCount, 1);
  assert.deepStrictEqual(tailoredCalls, [{ jobId: targetJob.id, mode: 'balanced' }]);
  console.log('    ✓ scheduled_tailor generates CVs for recommended jobs without CVs');

  // 6d. Unsupported jobType fails permanently instead of silently completing
  const badJob = await queueService.enqueueJob(
    userId,
    'non_existent_job_type' as any,
    {},
    undefined,
    `bad_${Date.now()}`
  );
  await testWorker.executeJob(badJob);
  const badSaved = await jobQueueRepository.getJobById(userId, badJob.id);
  assert.strictEqual(badSaved?.status, 'failed', 'Unsupported jobType must fail loudly');
  assert.ok(badSaved?.error?.includes('Unsupported background job type'));
  console.log('    ✓ Unsupported jobType fails permanently instead of silently completing');

  // 6e. Stale running job recovery after restart
  const stuckAudit = await queueService.enqueueJob(
    userId,
    'evidence_audit',
    {},
    undefined,
    `stuck_audit_${Date.now()}`
  );
  stuckAudit.status = 'running';
  await jobQueueRepository.saveBackgroundJob(userId, stuckAudit);

  const stuckSearch = await queueService.enqueueJob(
    userId,
    'job_search_agent',
    {},
    undefined,
    `stuck_search_${Date.now()}`
  );
  stuckSearch.status = 'running';
  await jobQueueRepository.saveBackgroundJob(userId, stuckSearch);

  const recoveredCount = await testWorker.recoverStaleRunningJobs();
  assert.ok(recoveredCount >= 2, 'Should recover both stale running jobs');

  const recoveredAudit = await jobQueueRepository.getJobById(userId, stuckAudit.id);
  const recoveredSearch = await jobQueueRepository.getJobById(userId, stuckSearch.id);
  assert.strictEqual(recoveredAudit?.status, 'queued', 'Retryable interrupted job should be re-queued');
  assert.strictEqual(recoveredSearch?.status, 'failed', 'Interrupted job_search_agent should be marked failed');
  console.log('    ✓ Stale running jobs are recovered cleanly after restart');
}
