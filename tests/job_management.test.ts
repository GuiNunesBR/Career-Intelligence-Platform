import assert from 'assert';
import http from 'http';
import { randomUUID } from 'crypto';
import { eq, inArray } from 'drizzle-orm';
import { app } from '../server/app.js';
import { db } from '../server/db/index.js';
import * as schema from '../server/db/schema.js';

export async function runJobManagementTests(): Promise<void> {
  console.log('  [TEST SUITE] Saved Job Management, Cascade Deletion & Isolation');

  const emailA = `job_mgmt_a_${Date.now()}@test.com`;
  const emailB = `job_mgmt_b_${Date.now()}@test.com`;

  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, () => resolve());
  });
  const port = (server.address() as any).port;
  const baseUrl = `http://localhost:${port}/api`;

  try {
    // 1. Unauthenticated access to /api/jobs and DELETE /api/jobs/:id must return 401
    const unauthGet = await fetch(`${baseUrl}/jobs`);
    assert.strictEqual(unauthGet.status, 401, 'Unauthenticated GET /api/jobs must return 401');

    const unauthDelete = await fetch(`${baseUrl}/jobs/job_nonexistent`, {
      method: 'DELETE',
    });
    assert.strictEqual(unauthDelete.status, 401, 'Unauthenticated DELETE /api/jobs/:id must return 401');
    console.log('    ✓ Unauthenticated job endpoints rejected with 401');

    // 2. Register User A and User B
    const regA = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailA, name: 'Job Manager A', password: 'Password123!' }),
    });
    assert.strictEqual(regA.status, 201);
    const dataA = await regA.json();
    const tokenA = dataA.session.token as string;
    const userIdA = dataA.user.id as string;

    const regB = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailB, name: 'Job Manager B', password: 'Password123!' }),
    });
    assert.strictEqual(regB.status, 201);
    const dataB = await regB.json();
    const tokenB = dataB.session.token as string;

    // 3. User A saves two jobs
    const jobPayload = (title: string, company: string) => ({
      company,
      title,
      location: 'São Paulo, SP',
      seniority: 'Senior',
      employmentType: 'Full-time',
      description: `Role description for ${title}`,
      requirements: [
        {
          requirementId: 'req_1',
          category: 'Technical',
          description: 'Distributed systems',
          importance: 'critical',
          evidenceRequired: 'Production ownership',
        },
      ],
      rawText: `Full raw description for ${title} at ${company}`,
    });

    const job1Res = await fetch(`${baseUrl}/jobs`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(jobPayload('Staff Platform Engineer', 'Alpha Systems')),
    });
    assert.strictEqual(job1Res.status, 201);
    const { job: job1 } = await job1Res.json();

    const job2Res = await fetch(`${baseUrl}/jobs`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(jobPayload('Engineering Manager', 'Beta Cloud')),
    });
    assert.strictEqual(job2Res.status, 201);
    const { job: job2 } = await job2Res.json();

    // Seed derived artifacts (fit_analysis, tailored_cv, cover_letter, application) on job1
    await db.insert(schema.fitAnalyses).values({
      id: `fa_${randomUUID()}`,
      userId: userIdA,
      jobId: job1.id,
      overallSummary: 'Strong fit',
      dimensions: { functionalFit: 85 },
      evidenceMatrix: [],
      strongMatches: ['Distributed systems'],
      transferableExperiences: [],
      domainGaps: [],
      missingEvidence: [],
      recommendedCvFocus: [],
    });

    await db.insert(schema.tailoredCvs).values({
      id: `cv_${randomUUID()}`,
      userId: userIdA,
      jobId: job1.id,
      mode: 'balanced',
      headline: 'Staff Engineer',
      summary: 'Grounded summary',
      selectedExperiences: [],
      selectedSkills: [],
      selectedProjects: [],
      atsKeywordsMatched: [],
      honestyAuditNotes: [],
    });

    await db.insert(schema.coverLetters).values({
      id: `cl_${randomUUID()}`,
      userId: userIdA,
      jobId: job1.id,
      recipient: 'Hiring Team',
      subject: 'Staff Platform Engineer',
      content: 'Grounded cover letter',
      groundedFacts: [],
    });

    await db.insert(schema.applications).values({
      id: `app_${randomUUID()}`,
      userId: userIdA,
      jobId: job1.id,
      jobTitle: job1.title,
      company: job1.company,
      status: 'Saved',
      notes: 'Tracked opportunity',
      timeline: [{ status: 'Saved', timestamp: new Date().toISOString() }],
    });

    // 4. Cross-user DELETE returns 404 and preserves User A job + artifacts
    const crossDel = await fetch(`${baseUrl}/jobs/${job1.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.strictEqual(crossDel.status, 404, 'Cross-user DELETE /api/jobs/:id must return 404');
    const crossDelBody = await crossDel.json();
    assert.strictEqual(crossDelBody.success, false);
    console.log('    ✓ Cross-user DELETE /api/jobs/:id isolated with 404');

    // 5. User A deletes job1 -> cascades derived artifacts while keeping job2 intact
    const delOwn = await fetch(`${baseUrl}/jobs/${job1.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(delOwn.status, 200);
    const delOwnBody = await delOwn.json();
    assert.strictEqual(delOwnBody.success, true);

    // Repeating DELETE on deleted job returns 404
    const repeatDel = await fetch(`${baseUrl}/jobs/${job1.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(repeatDel.status, 404, 'Deleting already-deleted job must return 404');

    const remainingJobsRes = await fetch(`${baseUrl}/jobs`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const { jobs: remainingJobs } = await remainingJobsRes.json();
    assert.strictEqual(remainingJobs.length, 1);
    assert.strictEqual(remainingJobs[0].id, job2.id);

    const remainingAnalyses = await db
      .select()
      .from(schema.fitAnalyses)
      .where(eq(schema.fitAnalyses.jobId, job1.id));
    const remainingCvs = await db
      .select()
      .from(schema.tailoredCvs)
      .where(eq(schema.tailoredCvs.jobId, job1.id));
    const remainingLetters = await db
      .select()
      .from(schema.coverLetters)
      .where(eq(schema.coverLetters.jobId, job1.id));
    const remainingApps = await db
      .select()
      .from(schema.applications)
      .where(eq(schema.applications.jobId, job1.id));

    assert.strictEqual(remainingAnalyses.length, 0, 'Fit analysis must cascade delete with job');
    assert.strictEqual(remainingCvs.length, 0, 'Tailored CV must cascade delete with job');
    assert.strictEqual(remainingLetters.length, 0, 'Cover letter must cascade delete with job');
    assert.strictEqual(remainingApps.length, 0, 'Application must cascade delete with job');
    console.log('    ✓ Job deletion cascaded all derived artifacts and preserved remaining jobs');
  } finally {
    await db.delete(schema.users).where(inArray(schema.users.email, [emailA, emailB]));
    server.close();
  }
}
