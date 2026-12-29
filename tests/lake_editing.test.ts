import assert from 'assert';
import http from 'http';
import { eq } from 'drizzle-orm';
import { app } from '../server/app.js';
import { db } from '../server/db/index.js';
import * as schema from '../server/db/schema.js';

export async function runLakeEditingTests() {
  console.log('  [TEST SUITE] Career Lake Full Editing (Profile, Contact, Certifications & Records)');

  const emailA = 'lake_edit_a@test.com';
  const emailB = 'lake_edit_b@test.com';
  await db.delete(schema.users).where(eq(schema.users.email, emailA));
  await db.delete(schema.users).where(eq(schema.users.email, emailB));

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, () => resolve()));
  const port = (server.address() as any).port;
  const baseUrl = `http://localhost:${port}/api`;

  try {
    const regA = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailA, name: 'Ana Lake', password: 'password1234' }),
    });
    assert.strictEqual(regA.status, 201);
    const tokenA = (await regA.json()).session.token;

    const regB = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailB, name: 'Bruno Lake', password: 'password1234' }),
    });
    assert.strictEqual(regB.status, 201);
    const tokenB = (await regB.json()).session.token;

    // 1. Update Profile with contact & certifications
    const profRes = await fetch(`${baseUrl}/lake/profile`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        headline: 'Staff Quality Engineer',
        summary: 'Focused on reliable delivery and test engineering.',
        location: 'São Paulo, SP',
        targetRoles: ['Staff QA', 'QA Manager'],
        contact: {
          fullName: 'Ana Lake',
          email: 'ana.lake@example.com',
          phone: '(11) 98888-7777',
          linkedin: 'linkedin.com/in/analake',
          city: 'São Paulo',
          state: 'SP',
          country: 'Brasil',
        },
        certifications: [
          { name: 'ISTQB CTFL', issuer: 'ISTQB', year: '2023' },
        ],
      }),
    });
    assert.strictEqual(profRes.status, 200);
    const profData = await profRes.json();
    assert.strictEqual(profData.profile.contact?.email, 'ana.lake@example.com');
    assert.strictEqual(profData.profile.contact?.phone, '(11) 98888-7777');
    assert.strictEqual(profData.profile.certifications?.length, 1);
    assert.strictEqual(profData.profile.certifications[0].name, 'ISTQB CTFL');
    console.log('    ✓ PUT /api/lake/profile persists contact and certifications');

    // 2. Create & Edit Experience
    const createExp = await fetch(`${baseUrl}/lake/experience`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        company: 'Acme',
        title: 'QA Analyst',
        startDate: '2022-01',
        domain: 'SaaS',
        location: 'SP',
        description: 'Automated tests.',
      }),
    });
    const expId = (await createExp.json()).experience.id;

    const editExp = await fetch(`${baseUrl}/lake/experience/${expId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Senior QA Engineer', endDate: '2025-12', isCurrent: false }),
    });
    assert.strictEqual(editExp.status, 200);
    const editExpData = await editExp.json();
    assert.strictEqual(editExpData.experience.title, 'Senior QA Engineer');
    assert.strictEqual(editExpData.experience.endDate, '2025-12');
    assert.strictEqual(editExpData.experience.isCurrent, false);

    // Cross-user PUT experience blocked (404)
    const crossExp = await fetch(`${baseUrl}/lake/experience/${expId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokenB}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Hijacked' }),
    });
    assert.strictEqual(crossExp.status, 404);

    // Unauthenticated PUT blocked (401)
    const unauthExp = await fetch(`${baseUrl}/lake/experience/${expId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'No Auth' }),
    });
    assert.strictEqual(unauthExp.status, 401);
    console.log('    ✓ PUT /api/lake/experience/:id updates own record and enforces 401/404 isolation');

    // 3. Create & Edit Project, Skill, Evidence
    const createProj = await fetch(`${baseUrl}/lake/project`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        experienceId: expId,
        name: 'CI Pipeline',
        description: 'Built test harness',
        domain: 'QA',
        scope: 'Company-wide',
        technologies: ['Playwright'],
      }),
    });
    const projId = (await createProj.json()).project.id;
    const editProj = await fetch(`${baseUrl}/lake/project/${projId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'E2E CI Pipeline', technologies: ['Playwright', 'Vitest'], metrics: '50% faster CI' }),
    });
    assert.strictEqual(editProj.status, 200);
    assert.strictEqual((await editProj.json()).project.metrics, '50% faster CI');

    const createSkill = await fetch(`${baseUrl}/lake/skill`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Playwright', category: 'Tool', proficiency: 'Competent', yearsExperience: 2 }),
    });
    const skillId = (await createSkill.json()).skill.id;
    const editSkill = await fetch(`${baseUrl}/lake/skill/${skillId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ proficiency: 'Expert', yearsExperience: 4 }),
    });
    assert.strictEqual(editSkill.status, 200);
    assert.strictEqual((await editSkill.json()).skill.proficiency, 'Expert');

    const createEv = await fetch(`${baseUrl}/lake/evidence`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        experienceId: expId,
        type: 'direct',
        statement: 'Cut regression time significantly across services',
        source: 'Release metrics',
        confidence: 'medium',
      }),
    });
    const evId = (await createEv.json()).evidence.id;
    const editEv = await fetch(`${baseUrl}/lake/evidence/${evId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ metric: '55% reduction in runtime', confidence: 'high' }),
    });
    assert.strictEqual(editEv.status, 200);
    const editEvData = await editEv.json();
    assert.strictEqual(editEvData.evidence.metric, '55% reduction in runtime');
    assert.strictEqual(editEvData.evidence.confidence, 'high');

    // Cross-user PUT evidence blocked (404)
    const crossEv = await fetch(`${baseUrl}/lake/evidence/${evId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokenB}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ metric: 'tampered' }),
    });
    assert.strictEqual(crossEv.status, 404);
    console.log('    ✓ PUT /api/lake/{project,skill,evidence}/:id works and enforces cross-user isolation');
  } finally {
    await db.delete(schema.users).where(eq(schema.users.email, emailA));
    await db.delete(schema.users).where(eq(schema.users.email, emailB));
    server.close();
  }
}
