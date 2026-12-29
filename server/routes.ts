import express, { Response, NextFunction } from 'express';
import {
  authService,
  careerLakeService,
  jobService,
  analysisService,
  tailoringService,
  applicationService,
  queueService,
  automationService,
  aiService
} from './container.js';
import { searchAgentRepository } from './repositories/sqlite.search_agent.repository.js';
import { authMiddleware, AuthenticatedRequest } from './middleware/auth.middleware.js';
import multer from 'multer';
import { validateBody } from './middleware/validation.middleware.js';
import { aiRateLimiter, authRateLimiter, renderRateLimiter } from './middleware/security.middleware.js';
import {
  LoginSchema,
  RegisterSchema,
  CareerProfileUpdateSchema,
  ExperienceCreateSchema,
  ExperienceUpdateSchema,
  ProjectCreateSchema,
  ProjectUpdateSchema,
  SkillCreateSchema,
  SkillUpdateSchema,
  EvidenceCreateSchema,
  EvidenceUpdateSchema,
  JobParseSchema,
  SearchAgentCreateSchema,
  SearchPromptSchema,
  SearchRunSchema,
  JobCreateSchema,
  FitAnalysisRequestSchema,
  TailorCVRequestSchema,
  CoverLetterRequestSchema,
  ApplicationCreateSchema,
  ApplicationStatusUpdateSchema,
  BackgroundJobEnqueueSchema,
  UserAutomationCreateSchema,
  UserAutomationUpdateSchema,
} from './validation/schemas.js';

export const apiRouter = express.Router();

// ==========================================
// 1. AUTHENTICATION (Zero fallback, Real tokens)
// ==========================================

import { extractResumeText } from './services/pdf-extract.service.js';
import { buildCvHtml, renderPdf, atsCheck } from './services/cv-render.service.js';
import { planSearchFromPrompt } from './ai-search.js';
import { planFromDraft, sanitizePlan } from './services/job-search.service.js';
import { jobRepository, analysisRepository, tailoringRepository, careerLakeRepository } from './container.js';
import { randomUUID } from 'crypto';

apiRouter.post('/auth/login', authRateLimiter, validateBody(LoginSchema), async (req, res) => {
  try {
    const result = await authService.login(req.body);
    res.json(result);
  } catch (err: any) {
    res.status(401).json({
      error: {
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid credentials',
      },
      code: 'INVALID_CREDENTIALS',
      message: 'Invalid credentials',
    });
  }
});

apiRouter.post('/auth/register', authRateLimiter, validateBody(RegisterSchema), async (req, res) => {
  try {
    const { email, name, password, role } = req.body;
    const result = await authService.register(email, name, password, role);
    res.status(201).json(result);
  } catch (err: any) {
    res.status(409).json({
      error: {
        code: 'REGISTER_FAILED',
        message: err.message || 'Registration failed',
      },
      code: 'REGISTER_FAILED',
      message: err.message || 'Registration failed',
    });
  }
});

apiRouter.get('/auth/me', authMiddleware, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});

apiRouter.post('/auth/logout', authMiddleware, async (req: AuthenticatedRequest, res) => {
  const token = req.headers.authorization?.substring(7).trim();
  if (token) {
    await authService.logout(token);
  }
  res.json({ success: true, message: 'Logged out successfully' });
});

// ==========================================
// 2. CAREER LAKE (Ground Truth / Source of Truth)
// ==========================================

const MAX_CV_BYTES = 5 * 1024 * 1024;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_CV_BYTES, files: 1 } });

const uploadSingleCV = (req: AuthenticatedRequest, res: Response, next: NextFunction) =>
  upload.single('file')(req, res, (err: any) => {
    if (err?.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: { code: 'FILE_TOO_LARGE', message: 'O arquivo excede o limite de 5 MB.' } });
    }
    next(err);
  });

apiRouter.post('/lake/upload-cv', authMiddleware, aiRateLimiter, uploadSingleCV, async (req: AuthenticatedRequest, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: { code: 'NO_FILE', message: 'Nenhum arquivo enviado.' } });
    }

    // Layout-aware extraction; rejects non-PDFs and image-only (scanned) PDFs with a clear message
    const extraction = await extractResumeText(req.file.buffer);

    const job = await queueService.enqueueJob(
      req.user!.id,
      'document_parse',
      { rawText: extraction.text, fileName: req.file.originalname, extractionWarnings: extraction.warnings },
      undefined,
      `cv_upload_${Date.now()}`
    );

    res.status(202).json({
      success: true,
      message: 'CV uploaded successfully. Processing in background.',
      jobId: job.id,
      warnings: extraction.warnings,
    });
  } catch (err) {
    next(err);
  }
});

apiRouter.get('/lake', authMiddleware, async (req: AuthenticatedRequest, res) => {
  try {
    const lake = await careerLakeService.getUserLake(req.user!.id);
    res.json({ lake });
  } catch (err) {
    console.error('Error during upload-cv:', err);
    res.status(500).json({ error: String(err) });
  }
});

apiRouter.put(
  '/lake/profile',
  authMiddleware,
  validateBody(CareerProfileUpdateSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const profile = await careerLakeService.updateProfile(req.user!.id, req.body);
      res.json({ profile });
    } catch (err) {
      next(err);
    }
  }
);

apiRouter.post(
  '/lake/experience',
  authMiddleware,
  validateBody(ExperienceCreateSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const experience = await careerLakeService.addExperience(req.user!.id, req.body);
      res.status(201).json({ experience });
    } catch (err) {
      next(err);
    }
  }
);

apiRouter.post(
  '/lake/project',
  authMiddleware,
  validateBody(ProjectCreateSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const project = await careerLakeService.addProject(req.user!.id, req.body);
      res.status(201).json({ project });
    } catch (err) {
      next(err);
    }
  }
);

apiRouter.post(
  '/lake/skill',
  authMiddleware,
  validateBody(SkillCreateSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const skill = await careerLakeService.addSkill(req.user!.id, req.body);
      res.status(201).json({ skill });
    } catch (err) {
      next(err);
    }
  }
);

apiRouter.post(
  '/lake/evidence',
  authMiddleware,
  validateBody(EvidenceCreateSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const evidence = await careerLakeService.addEvidence(req.user!.id, req.body);
      res.status(201).json({ evidence });
    } catch (err) {
      next(err);
    }
  }
);

apiRouter.put(
  '/lake/experience/:id',
  authMiddleware,
  validateBody(ExperienceUpdateSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const experience = await careerLakeService.updateExperience(req.user!.id, req.params.id, req.body);
      if (!experience) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Experiência não encontrada.' } });
      }
      res.json({ experience });
    } catch (err) {
      next(err);
    }
  }
);

apiRouter.put(
  '/lake/project/:id',
  authMiddleware,
  validateBody(ProjectUpdateSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const project = await careerLakeService.updateProject(req.user!.id, req.params.id, req.body);
      if (!project) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Projeto não encontrado.' } });
      }
      res.json({ project });
    } catch (err) {
      next(err);
    }
  }
);

apiRouter.put(
  '/lake/skill/:id',
  authMiddleware,
  validateBody(SkillUpdateSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const skill = await careerLakeService.updateSkill(req.user!.id, req.params.id, req.body);
      if (!skill) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Competência não encontrada.' } });
      }
      res.json({ skill });
    } catch (err) {
      next(err);
    }
  }
);

apiRouter.put(
  '/lake/evidence/:id',
  authMiddleware,
  validateBody(EvidenceUpdateSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const evidence = await careerLakeService.updateEvidence(req.user!.id, req.params.id, req.body);
      if (!evidence) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Evidência não encontrada.' } });
      }
      res.json({ evidence });
    } catch (err) {
      next(err);
    }
  }
);

// Deleting Lake records lets the user correct what an import got wrong
const LAKE_ENTITIES = ['experience', 'project', 'skill', 'evidence'] as const;
apiRouter.delete('/lake/:entity/:id', authMiddleware, async (req: AuthenticatedRequest, res, next) => {
  try {
    const entity = req.params.entity as (typeof LAKE_ENTITIES)[number];
    if (!LAKE_ENTITIES.includes(entity)) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Unknown Lake entity' } });
    }
    const deleted = await careerLakeService.deleteRecord(req.user!.id, entity, req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Registro não encontrado.' } });
    }
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 3. JOBS & PARSING
// ==========================================

apiRouter.get('/jobs', authMiddleware, async (req: AuthenticatedRequest, res, next) => {
  try {
    const jobs = await jobService.getJobs(req.user!.id);
    res.json({ jobs });
  } catch (err) {
    next(err);
  }
});

apiRouter.post(
  '/jobs/parse',
  authMiddleware,
  aiRateLimiter,
  validateBody(JobParseSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = await aiService.parseJob(req.body.text);
      res.json({ parsed });
    } catch (err) {
      next(err);
    }
  }
);

apiRouter.post(
  '/jobs',
  authMiddleware,
  validateBody(JobCreateSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const job = await jobService.createJob(req.user!.id, req.body);
      res.status(201).json({ job });
    } catch (err) {
      next(err);
    }
  }
);

apiRouter.delete('/jobs/:id', authMiddleware, async (req: AuthenticatedRequest, res, next) => {
  try {
    const deleted = await jobService.deleteJob(req.user!.id, req.params.id);
    res.json({ success: deleted });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 4. FIT ANALYSIS & EVIDENCE MATRIX
// ==========================================

// Direct fit endpoint (with jobId in body)
apiRouter.post(
  '/analysis/fit',
  authMiddleware,
  aiRateLimiter,
  validateBody(FitAnalysisRequestSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const analysis = await analysisService.runFitAnalysis(req.user!.id, req.body.jobId);
      res.json({ analysis });
    } catch (err) {
      next(err);
    }
  }
);

apiRouter.get('/analysis/:jobId', authMiddleware, async (req: AuthenticatedRequest, res, next) => {
  try {
    const analysis = await analysisService.getAnalysisForJob(req.user!.id, req.params.jobId);
    res.json({ analysis });
  } catch (err) {
    next(err);
  }
});

// Job-scoped routes: /jobs/:jobId/analysis & /jobs/:jobId/analyze
apiRouter.get('/jobs/:jobId/analysis', authMiddleware, async (req: AuthenticatedRequest, res, next) => {
  try {
    const analysis = await analysisService.getAnalysisForJob(req.user!.id, req.params.jobId);
    res.json({ analysis });
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/jobs/:jobId/analyze', authMiddleware, aiRateLimiter, async (req: AuthenticatedRequest, res, next) => {
  try {
    const analysis = await analysisService.runFitAnalysis(req.user!.id, req.params.jobId);
    res.json({ analysis });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 5. TAILORED CV & COVER LETTER
// ==========================================

apiRouter.post(
  '/tailor/cv',
  authMiddleware,
  aiRateLimiter,
  validateBody(TailorCVRequestSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const cv = await tailoringService.generateTailoredCV(req.user!.id, req.body.jobId, req.body.mode, req.body.language);
      res.json({ cv });
    } catch (err) {
      next(err);
    }
  }
);

apiRouter.get('/tailor/cv/:jobId', authMiddleware, async (req: AuthenticatedRequest, res, next) => {
  try {
    const cv = await tailoringService.getTailoredCV(req.user!.id, req.params.jobId);
    res.json({ cv });
  } catch (err) {
    next(err);
  }
});

apiRouter.post(
  '/tailor/cover-letter',
  authMiddleware,
  aiRateLimiter,
  validateBody(CoverLetterRequestSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const coverLetter = await tailoringService.generateCoverLetter(req.user!.id, req.body.jobId);
      res.json({ coverLetter });
    } catch (err) {
      next(err);
    }
  }
);

apiRouter.get('/tailor/cover-letter/:jobId', authMiddleware, async (req: AuthenticatedRequest, res, next) => {
  try {
    const coverLetter = await tailoringService.getCoverLetter(req.user!.id, req.params.jobId);
    res.json({ coverLetter });
  } catch (err) {
    next(err);
  }
});

// Job-scoped routes: /jobs/:jobId/cv & /jobs/:jobId/cover-letter
apiRouter.get('/jobs/:jobId/cv', authMiddleware, async (req: AuthenticatedRequest, res, next) => {
  try {
    const cv = await tailoringService.getTailoredCV(req.user!.id, req.params.jobId);
    res.json({ cv });
  } catch (err) {
    next(err);
  }
});

// ATS-friendly PDF of the tailored CV (single column, real text layer)
apiRouter.get('/jobs/:jobId/cv/pdf', authMiddleware, renderRateLimiter, async (req: AuthenticatedRequest, res, next) => {
  try {
    const cv = await tailoringService.getTailoredCV(req.user!.id, req.params.jobId);
    if (!cv) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Gere o CV antes de exportar.' } });
    const lake = await careerLakeService.getUserLake(req.user!.id);
    const pdf = await renderPdf(buildCvHtml(cv, lake, req.user!.name));
    const fileName = `CV - ${(lake.profile?.contact?.fullName || req.user!.name).replace(/[^\p{L}\p{N} _-]/gu, '')}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`);
    res.send(pdf);
  } catch (err) {
    next(err);
  }
});

// Reads the generated PDF back like an ATS and reports sections, contact and keyword coverage
apiRouter.get('/jobs/:jobId/cv/ats-check', authMiddleware, renderRateLimiter, async (req: AuthenticatedRequest, res, next) => {
  try {
    const cv = await tailoringService.getTailoredCV(req.user!.id, req.params.jobId);
    if (!cv) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Gere o CV antes da checagem ATS.' } });
    const lake = await careerLakeService.getUserLake(req.user!.id);
    const pdf = await renderPdf(buildCvHtml(cv, lake, req.user!.name));
    res.json({ atsCheck: await atsCheck(pdf, cv, lake) });
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/jobs/:jobId/cv', authMiddleware, aiRateLimiter, async (req: AuthenticatedRequest, res, next) => {
  try {
    const mode = req.body?.mode || 'balanced';
    // No language chosen: the service follows the job posting's language
    const language = req.body?.language;
    const cv = await tailoringService.generateTailoredCV(req.user!.id, req.params.jobId, mode, language);
    res.json({ cv });
  } catch (err) {
    next(err);
  }
});

apiRouter.get('/jobs/:jobId/cover-letter', authMiddleware, async (req: AuthenticatedRequest, res, next) => {
  try {
    const coverLetter = await tailoringService.getCoverLetter(req.user!.id, req.params.jobId);
    res.json({ coverLetter });
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/jobs/:jobId/cover-letter', authMiddleware, aiRateLimiter, async (req: AuthenticatedRequest, res, next) => {
  try {
    const coverLetter = await tailoringService.generateCoverLetter(req.user!.id, req.params.jobId);
    res.json({ coverLetter });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 6. APPLICATION TRACKING
// ==========================================

apiRouter.get('/applications', authMiddleware, async (req: AuthenticatedRequest, res, next) => {
  try {
    const applications = await applicationService.getApplications(req.user!.id);
    res.json({ applications });
  } catch (err) {
    next(err);
  }
});

apiRouter.post(
  '/applications',
  authMiddleware,
  validateBody(ApplicationCreateSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const application = await applicationService.createApplication(req.user!.id, req.body);
      res.json({ application });
    } catch (err) {
      next(err);
    }
  }
);

const handleStatusUpdate = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const application = await applicationService.updateApplicationStatus(
      req.user!.id,
      req.params.id,
      req.body.status
    );
    res.json({ application });
  } catch (err) {
    next(err);
  }
};

apiRouter.put(
  '/applications/:id/status',
  authMiddleware,
  validateBody(ApplicationStatusUpdateSchema),
  handleStatusUpdate
);

apiRouter.patch(
  '/applications/:id/status',
  authMiddleware,
  validateBody(ApplicationStatusUpdateSchema),
  handleStatusUpdate
);

apiRouter.delete('/applications/:id', authMiddleware, async (req: AuthenticatedRequest, res, next) => {
  try {
    const deleted = await applicationService.deleteApplication(req.user!.id, req.params.id);
    res.json({ success: deleted });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 7. BACKGROUND WORKER & JOB QUEUE
// ==========================================

const handleGetWorkerJobs = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const backgroundJobs = await queueService.getJobs(req.user!.id);
    res.json({ backgroundJobs });
  } catch (err) {
    next(err);
  }
};

const handleEnqueueJob = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const job = await queueService.enqueueJob(
      req.user!.id,
      req.body.jobType,
      req.body.payload,
      req.body.scheduledAt
    );
    res.json({ backgroundJob: job, job });
  } catch (err) {
    next(err);
  }
};

apiRouter.get('/worker/jobs', authMiddleware, handleGetWorkerJobs);
apiRouter.get('/background-jobs', authMiddleware, handleGetWorkerJobs);

apiRouter.post(
  '/worker/enqueue',
  authMiddleware,
  aiRateLimiter,
  validateBody(BackgroundJobEnqueueSchema),
  handleEnqueueJob
);
apiRouter.post(
  '/background-jobs',
  authMiddleware,
  aiRateLimiter,
  validateBody(BackgroundJobEnqueueSchema),
  handleEnqueueJob
);

apiRouter.post('/worker/cancel/:id', authMiddleware, async (req: AuthenticatedRequest, res, next) => {
  try {
    const job = await queueService.cancelJob(req.user!.id, req.params.id);
    res.json({ job });
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/worker/retry/:id', authMiddleware, async (req: AuthenticatedRequest, res, next) => {
  try {
    const job = await queueService.retryJob(req.user!.id, req.params.id);
    res.json({ job });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 8. DASHBOARD STATS
// ==========================================

apiRouter.get('/stats', authMiddleware, async (req: AuthenticatedRequest, res, next) => {
  try {
    const userId = req.user!.id;
    const [lake, jobs, apps, bgJobs] = await Promise.all([
      careerLakeService.getUserLake(userId),
      jobService.getJobs(userId),
      applicationService.getApplications(userId),
      queueService.getJobs(userId),
    ]);

    const stats = {
      evidencesCount: lake.evidences.length,
      directEvidences: lake.evidences.filter((e) => e.type === 'direct').length,
      transferableEvidences: lake.evidences.filter((e) => e.type === 'transferable').length,
      metricsCount: lake.evidences.filter((e) => Boolean(e.metric)).length,
      jobsCount: jobs.length,
      applicationsCount: apps.length,
      activeApplications: apps.filter((a) => a.status !== 'Rejected' && a.status !== 'Withdrawn').length,
      backgroundJobsQueued: bgJobs.filter((b) => b.status === 'queued' || b.status === 'running').length,
    };

    res.json({ stats });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 9. RECURRING AUTOMATIONS (UserAutomation)
// ==========================================

apiRouter.get('/automations', authMiddleware, async (req: AuthenticatedRequest, res, next) => {
  try {
    const automations = await automationService.getAutomations(req.user!.id);
    res.json({ automations });
  } catch (err) {
    next(err);
  }
});

apiRouter.post(
  '/automations',
  authMiddleware,
  validateBody(UserAutomationCreateSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const automation = await automationService.createAutomation(req.user!.id, req.body);
      res.json({ automation });
    } catch (err) {
      next(err);
    }
  }
);

apiRouter.put(
  '/automations/:id',
  authMiddleware,
  validateBody(UserAutomationUpdateSchema),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const automation = await automationService.updateAutomation(req.user!.id, req.params.id, req.body);
      res.json({ automation });
    } catch (err) {
      next(err);
    }
  }
);

apiRouter.delete('/automations/:id', authMiddleware, async (req: AuthenticatedRequest, res, next) => {
  try {
    const deleted = await automationService.deleteAutomation(req.user!.id, req.params.id);
    res.json({ success: deleted });
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/automations/:id/trigger', authMiddleware, aiRateLimiter, async (req: AuthenticatedRequest, res, next) => {
  try {
    const automation = await automationService.triggerAutomation(req.user!.id, req.params.id);
    res.json({ automation });
  } catch (err) {
    next(err);
  }
});

// 7. SEARCH AGENTS
// ==========================================

apiRouter.get('/search-agents', authMiddleware, async (req: AuthenticatedRequest, res, next) => {
  try {
    const agents = await searchAgentRepository.getByUserId(req.user!.id);
    res.json({ agents });
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/search-agents', authMiddleware, validateBody(SearchAgentCreateSchema), async (req: AuthenticatedRequest, res, next) => {
  try {
    const agent = await searchAgentRepository.create(req.user!.id, {
      name: req.body.name,
      prompt: req.body.prompt,
      plan: sanitizePlan(req.body.plan),
      frequency: req.body.frequency,
    });
    res.json({ agent });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 8. PROMPT-DRIVEN JOB SEARCH
// ==========================================

// Plain-language request → editable search plan
apiRouter.post('/job-search/plan', authMiddleware, aiRateLimiter, validateBody(SearchPromptSchema), async (req: AuthenticatedRequest, res, next) => {
  try {
    const lake = await careerLakeRepository.getUserLake(req.user!.id);
    const draft = await planSearchFromPrompt(req.body.prompt, lake);
    res.json(planFromDraft(draft));
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/job-search/run', authMiddleware, aiRateLimiter, validateBody(SearchRunSchema), async (req: AuthenticatedRequest, res, next) => {
  try {
    const running = (await queueService.getJobs(req.user!.id)).find(
      (j) => j.jobType === 'job_search_agent' && (j.status === 'queued' || j.status === 'running')
    );
    if (running) {
      return res.status(409).json({ error: { code: 'SEARCH_RUNNING', message: 'Já existe uma busca em andamento. Aguarde ela terminar.' } });
    }
    const plan = sanitizePlan(req.body.plan);
    const backgroundJob = await queueService.enqueueJob(
      req.user!.id,
      'job_search_agent',
      { plan, prompt: req.body.prompt || null },
      undefined,
      `search_${randomUUID()}`
    );
    res.status(202).json({ backgroundJob });
  } catch (err) {
    next(err);
  }
});

apiRouter.get('/job-search/runs', authMiddleware, async (req: AuthenticatedRequest, res, next) => {
  try {
    const runs = (await queueService.getJobs(req.user!.id))
      .filter((j) => j.jobType === 'job_search_agent')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 30)
      .map((j) => ({
        id: j.id,
        status: j.status,
        progress: j.progress,
        createdAt: j.createdAt,
        finishedAt: j.finishedAt,
        prompt: j.payload?.prompt || null,
        terms: j.payload?.plan?.terms || String(j.payload?.roles || '').split(',').filter(Boolean),
        stats: j.result?.stats || null,
      }));
    res.json({ runs });
  } catch (err) {
    next(err);
  }
});

// One run with its ranked jobs, analyses, CV availability and the discarded list
apiRouter.get('/job-search/runs/:id', authMiddleware, async (req: AuthenticatedRequest, res, next) => {
  try {
    const userId = req.user!.id;
    const run = await queueService.getJobById(userId, req.params.id);
    if (!run || run.jobType !== 'job_search_agent') {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Busca não encontrada.' } });
    }
    const load = async (jobId: string) => {
      const job = await jobRepository.getJobById(userId, jobId);
      if (!job) return null;
      const [analysis, cv] = await Promise.all([
        analysisRepository.getAnalysisForJob(userId, jobId),
        tailoringRepository.getTailoredCVForJob(userId, jobId),
      ]);
      return { job, analysis, hasCv: !!cv };
    };
    const items = (await Promise.all((run.result?.rankedJobIds || []).map(load))).filter(Boolean);
    const alreadySaved = (await Promise.all((run.result?.alreadySavedJobIds || []).map(load))).filter(Boolean);
    res.json({
      run: {
        id: run.id,
        status: run.status,
        progress: run.progress,
        createdAt: run.createdAt,
        finishedAt: run.finishedAt,
        logs: run.logs.slice(-40),
        prompt: run.result?.prompt ?? run.payload?.prompt ?? null,
        plan: run.result?.plan ?? run.payload?.plan ?? null,
        stats: run.result?.stats ?? null,
        discarded: run.result?.discarded ?? [],
      },
      items,
      alreadySaved,
    });
  } catch (err) {
    next(err);
  }
});

apiRouter.delete('/search-agents/:id', authMiddleware, async (req: AuthenticatedRequest, res, next) => {
  try {
    await searchAgentRepository.delete(req.params.id, req.user!.id);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

