import assert from 'assert';
import { app } from '../server/app.js';
import { db } from '../server/db/index.js';
import * as schema from '../server/db/schema.js';
import { eq } from 'drizzle-orm';
import http from 'http';

export async function runApiIntegrationTests() {
  console.log('--- API Integration Tests (PostgreSQL + Routes) ---');
  
  // Clear previous runs
  await db.delete(schema.users).where(eq(schema.users.email, 'integration@test.com'));

  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, () => resolve());
  });
  const port = (server.address() as any).port;
  const baseUrl = `http://localhost:${port}/api`;

  try {
    // 1. Auth: Register
    console.log('Testing /api/auth/register...');
    const regRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'integration@test.com', name: 'Integration User', password: 'password123' })
    });
    assert.strictEqual(regRes.status, 201, 'Registration should return 201');
    const regData = await regRes.json();
    assert.ok(regData.session?.token, 'Should return auth token');
    const token = regData.session.token;

    // 2. Career Lake: Get Profile
    console.log('Testing /api/lake (GET)...');
    const lakeRes = await fetch(`${baseUrl}/lake`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    assert.strictEqual(lakeRes.status, 200, 'Lake should return 200');
    const lakeData = await lakeRes.json();
    assert.ok(lakeData.lake, 'Response should contain lake');
    assert.ok(lakeData.lake.profile, 'Lake should contain profile');

    // 3. Career Lake: Add Experience
    console.log('Testing /api/lake/experience (POST)...');
    const expRes = await fetch(`${baseUrl}/lake/experience`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        company: 'Integration Corp',
        title: 'Tester',
        startDate: '2025-01-01',
        employmentType: 'full-time',
        domain: 'QA',
        location: 'Remote',
        description: 'Testing APIs'
      })
    });
    assert.strictEqual(expRes.status, 201, 'Experience creation should return 201');
    const expData = await expRes.json();
    assert.ok(expData.experience?.id, 'Experience should have ID');

    // 4. Job: Add Job
    console.log('Testing /api/jobs (POST)...');
    const jobRes = await fetch(`${baseUrl}/jobs`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        company: 'Target Corp',
        title: 'QA Engineer',
        location: 'Remote',
        seniority: 'Mid',
        employmentType: 'full-time',
        description: 'Need a QA',
        requirements: [{
          requirementId: 'req_1',
          category: 'Technical',
          description: 'Testing',
          importance: 'high',
          evidenceRequired: 'Unit test examples'
        }],
        rawText: 'Full job desc'
      })
    });
    assert.strictEqual(jobRes.status, 201, 'Job creation should return 201');
    const jobData = await jobRes.json();
    const jobId = jobData.job?.id;
    assert.ok(jobId, 'Job should have ID');

    // 5. Applications: Full CRUD, status update with note, duplicate check, and cross-user isolation
    console.log('Testing /api/applications (POST, GET, PATCH, DELETE)...');
    const unauthAppRes = await fetch(`${baseUrl}/applications`);
    assert.strictEqual(unauthAppRes.status, 401, 'Unauthenticated GET /applications must return 401');

    const createAppRes = await fetch(`${baseUrl}/applications`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jobId,
        jobTitle: 'QA Engineer',
        company: 'Target Corp',
        status: 'Ready to Apply',
        notes: 'High match based on test automation evidences.',
        salaryTarget: 'R$ 12.000',
        timeline: [
          { status: 'Saved', timestamp: new Date().toISOString(), note: 'Saved from analyzer' },
          { status: 'Ready to Apply', timestamp: new Date().toISOString(), note: 'CV ready' },
        ],
      }),
    });
    assert.strictEqual(createAppRes.status, 201, 'Application creation should return 201');
    const createAppData = await createAppRes.json();
    const appId = createAppData.application?.id;
    assert.ok(appId, 'Application should have an ID');
    assert.strictEqual(createAppData.application.jobTitle, 'QA Engineer');
    assert.strictEqual(createAppData.application.status, 'Ready to Apply');
    assert.strictEqual(createAppData.application.salaryTarget, 'R$ 12.000');

    // Duplicate application for same job returns 409
    const dupAppRes = await fetch(`${baseUrl}/applications`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jobId,
        jobTitle: 'QA Engineer',
        company: 'Target Corp',
        status: 'Saved',
      }),
    });
    assert.strictEqual(dupAppRes.status, 409, 'Duplicate application for same job should return 409');

    // Move to Applied with custom timeline note -> persists note and sets appliedAt
    const patchAppRes = await fetch(`${baseUrl}/applications/${appId}/status`, {
      method: 'PATCH',
      headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'Applied', note: 'Submitted via company portal' }),
    });
    assert.strictEqual(patchAppRes.status, 200, 'PATCH application status should return 200');
    const patchAppData = await patchAppRes.json();
    assert.strictEqual(patchAppData.application.status, 'Applied');
    assert.ok(patchAppData.application.appliedAt, 'Moving to Applied should populate appliedAt');
    const lastEvent = patchAppData.application.timeline[patchAppData.application.timeline.length - 1];
    assert.strictEqual(lastEvent.status, 'Applied');
    assert.strictEqual(lastEvent.note, 'Submitted via company portal');

    // Cross-user isolation on applications
    await db.delete(schema.users).where(eq(schema.users.email, 'integration-b@test.com'));
    const regBRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'integration-b@test.com', name: 'Other User', password: 'password123' }),
    });
    const tokenB = (await regBRes.json()).session.token;

    const foreignCreateRes = await fetch(`${baseUrl}/applications`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${tokenB}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId, jobTitle: 'QA Engineer', company: 'Target Corp', status: 'Saved' }),
    });
    assert.strictEqual(foreignCreateRes.status, 404, 'Creating application for another user job must return 404');

    const foreignPatchRes = await fetch(`${baseUrl}/applications/${appId}/status`, {
      method: 'PATCH',
      headers: { 'Authorization': `Bearer ${tokenB}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'Interview' }),
    });
    assert.strictEqual(foreignPatchRes.status, 404, 'Updating another user application must return 404');

    const deleteAppRes = await fetch(`${baseUrl}/applications/${appId}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${token}` },
    });
    assert.strictEqual(deleteAppRes.status, 200, 'Deleting own application should return 200');

    // 6. Auth: Invalid Login
    console.log('Testing /api/auth/login (Invalid)...');
    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'integration@test.com', password: 'wrong' })
    });
    assert.strictEqual(loginRes.status, 401, 'Wrong password should return 401');

    console.log('API Integration Tests passed successfully!\n');
  } finally {
    await db.delete(schema.users).where(eq(schema.users.email, 'integration@test.com'));
    await db.delete(schema.users).where(eq(schema.users.email, 'integration-b@test.com'));
    server.close();
  }
}
