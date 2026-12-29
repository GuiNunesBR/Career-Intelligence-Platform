import assert from 'assert';
import http from 'http';
import { eq } from 'drizzle-orm';
import { app } from '../server/app.js';
import { db } from '../server/db/index.js';
import * as schema from '../server/db/schema.js';
import {
  authService,
  careerLakeRepository,
  jobRepository,
  tailoringRepository,
} from '../server/container.js';
import { TailoringService } from '../server/services/tailoring.service.js';
import type { AIService } from '../server/services/ai.service.js';

export async function runTailoringVersionsTests() {
  console.log('  [TEST SUITE] Multi-Mode CV Versioning & Cover Letter Grounding');

  const emailA = `tailor_ver_a_${Date.now()}@test.com`;
  const emailB = `tailor_ver_b_${Date.now()}@test.com`;

  const regA = await authService.register(emailA, 'Carla Versoes', 'password1234');
  const regB = await authService.register(emailB, 'Daniel Outro', 'password1234');
  const userA = regA.user.id;
  const tokenA = regA.session.token;
  const tokenB = regB.session.token;

  const exp = await careerLakeRepository.addExperience(userA, {
    company: 'Acme Corp',
    title: 'Senior QA Engineer',
    startDate: '2021-01',
    isCurrent: true,
    employmentType: 'full-time',
    domain: 'SaaS',
    location: 'Remote',
    description: 'Led automated testing across web and API.',
  });
  const ev = await careerLakeRepository.addEvidence(userA, {
    experienceId: exp.id,
    type: 'direct',
    statement: 'Reduced regression suite duration by 45% using Playwright',
    metric: '45% reduction',
    source: 'CI metrics',
    confidence: 'high',
  });
  const job = await jobRepository.saveJob(userA, {
    id: `job_ver_${Date.now()}`,
    userId: userA,
    company: 'Global Tech',
    title: 'Staff QA Engineer',
    location: 'Remote',
    seniority: 'Staff',
    employmentType: 'full-time',
    description: 'We are looking for a Staff QA Engineer to scale automated testing across our platform.',
    requirements: [],
    rawText: 'We are looking for a Staff QA Engineer to scale automated testing across our platform.',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  let capturedLetterLang: string | undefined;
  let coverLetterMode: 'grounded_with_hallucinated_sentence' | 'malformed' = 'grounded_with_hallucinated_sentence';

  const mockAi = {
    tailorCV: async (_lake: any, _job: any, mode: string) => ({
      headline: `Staff QA (${mode})`,
      summary: `Summary for ${mode} mode with 45% reduction.`,
      selectedExperiences: [
        {
          experienceId: exp.id,
          bullets: [{ text: `Mode ${mode}: cut regression time by 45%`, evidenceIds: [ev.id] }],
        },
      ],
      selectedSkills: [],
      selectedProjects: [],
      jobKeywords: ['Playwright'],
      atsKeywordsMatched: ['Playwright'],
      honestyAuditNotes: [],
    }),
    generateCoverLetter: async (_lake: any, _job: any, options?: { language?: string }) => {
      capturedLetterLang = options?.language;
      if (coverLetterMode === 'malformed') {
        return { recipient: '', subject: '' } as any;
      }
      return {
        jobId: job.id,
        recipient: 'Hiring Team at Global Tech',
        subject: 'Application for Staff QA Engineer',
        content:
          'I reduced regression suite duration by 45% at Acme Corp. I also saved $99M across 14 countries.\n\nI look forward to discussing this opportunity.',
        groundedFacts: [
          'Reduced regression suite duration by 45% at Acme Corp',
          'Saved $99M across 14 countries',
        ],
      };
    },
  } as unknown as AIService;

  const svc = new TailoringService(tailoringRepository, jobRepository, careerLakeRepository, mockAi);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, () => resolve()));
  const port = (server.address() as any).port;
  const baseUrl = `http://localhost:${port}/api`;

  try {
    // 1. Generate all 3 modes for the same job -> all 3 persist independently
    await svc.generateTailoredCV(userA, job.id, 'conservative', 'en');
    await svc.generateTailoredCV(userA, job.id, 'balanced', 'en');
    await svc.generateTailoredCV(userA, job.id, 'aggressive', 'en');

    const allVersions = await svc.getTailoredCVsForJob(userA, job.id);
    assert.strictEqual(allVersions.length, 3, 'All 3 CV modes must persist independently per job');

    // HTTP routes: GET /jobs/:jobId/cvs and GET /jobs/:jobId/cv?mode=conservative
    const listRes = await fetch(`${baseUrl}/jobs/${job.id}/cvs`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(listRes.status, 200);
    const listData = await listRes.json();
    assert.strictEqual(listData.cvs.length, 3);

    const consRes = await fetch(`${baseUrl}/jobs/${job.id}/cv?mode=conservative`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(consRes.status, 200);
    const consData = await consRes.json();
    assert.strictEqual(consData.cv.mode, 'conservative');
    assert.ok(consData.cv.headline.includes('conservative'));

    // Cross-user isolation on GET /jobs/:jobId/cvs
    const foreignRes = await fetch(`${baseUrl}/jobs/${job.id}/cvs`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.strictEqual(foreignRes.status, 200);
    assert.strictEqual((await foreignRes.json()).cvs.length, 0, 'Other user must not see foreign CV versions');
    console.log('    ✓ Multi-mode CVs persist independently and query cleanly by mode');

    // 2. Cover letter detects English job language and strips ungrounded numeric sentences/facts
    const letter = await svc.generateCoverLetter(userA, job.id);
    assert.strictEqual(capturedLetterLang, 'en', 'Cover letter must auto-detect English from job description');
    assert.ok(letter.content.includes('45%'), 'Grounded 45% metric must be preserved');
    assert.ok(!letter.content.includes('99M'), 'Ungrounded $99M sentence must be stripped from cover letter content');
    assert.strictEqual(letter.groundedFacts.length, 1, 'Ungrounded fact must be stripped from groundedFacts');
    assert.ok(letter.groundedFacts[0].includes('45%'));
    console.log('    ✓ Cover letter detects language and strips ungrounded numeric claims');

    // 3. Malformed AI cover letter output maps cleanly to 422 AI_OUTPUT_INVALID (not 500)
    coverLetterMode = 'malformed';
    let caughtErr: any = null;
    try {
      await svc.generateCoverLetter(userA, job.id);
    } catch (e) {
      caughtErr = e;
    }
    assert.ok(caughtErr, 'Malformed cover letter must throw');
    assert.strictEqual(caughtErr.status, 422, 'Malformed cover letter must carry HTTP 422 status');
    assert.strictEqual(caughtErr.code, 'AI_OUTPUT_INVALID');
    console.log('    ✓ Malformed cover letter output maps to 422 AI_OUTPUT_INVALID');
  } finally {
    await db.delete(schema.users).where(eq(schema.users.email, emailA));
    await db.delete(schema.users).where(eq(schema.users.email, emailB));
    server.close();
  }
}
