import {
  jobQueueRepository,
  careerLakeRepository,
  jobRepository,
  analysisRepository,
  tailoringRepository,
  analysisService,
  aiService,
  tailoringService,
} from './container.js';
import { JobScraperService } from './services/job-scraper.service.js';
import { AIError } from './ai-provider.js';
import { buildResumeImport } from './services/resume-import.service.js';
import { runPlanSearch, sanitizePlan, planFromLegacyAgent } from './services/job-search.service.js';
import { screenJobPostings, verifyRuleClaims } from './ai-search.js';
import { PLAN_LIMITS, recommend } from '../src/shared/searchPlan.js';
import { randomUUID } from 'crypto';
import type { BackgroundJob, TailoringMode, UserCareerLake } from '../src/shared/types.js';

const MAX_RETRIES = 3;

class PermanentJobError extends Error {
  readonly permanent = true;
  constructor(message: string) {
    super(message);
    this.name = 'PermanentJobError';
  }
}

export interface WorkerDependencies {
  jobQueueRepository: typeof jobQueueRepository;
  careerLakeRepository: typeof careerLakeRepository;
  jobRepository: typeof jobRepository;
  analysisRepository: typeof analysisRepository;
  tailoringRepository: typeof tailoringRepository;
  analysisService: Pick<typeof analysisService, 'runFitAnalysis'>;
  aiService: typeof aiService;
  tailoringService: Pick<typeof tailoringService, 'generateTailoredCV'>;
}

const DEFAULT_DEPS: WorkerDependencies = {
  jobQueueRepository,
  careerLakeRepository,
  jobRepository,
  analysisRepository,
  tailoringRepository,
  analysisService,
  aiService,
  tailoringService,
};

function computeEvidenceAudit(lake: UserCareerLake) {
  const totalEvidences = lake.evidences.length;
  const verifiedCount = lake.evidences.filter((e) => e.confidence === 'high').length;
  const hasMetricsCount = lake.evidences.filter((e) => e.metric && e.metric.trim().length > 0).length;
  return {
    totalEvidences,
    verifiedDirect: verifiedCount,
    quantitativeMetrics: hasMetricsCount,
    auditHealthScore: Math.round(((verifiedCount + hasMetricsCount) / (totalEvidences * 2 || 1)) * 100),
  };
}

export class BackgroundWorker {
  private isProcessing = false;
  private hasRecoveredStale = false;
  private timer: NodeJS.Timeout | null = null;
  private readonly deps: WorkerDependencies;

  constructor(deps: Partial<WorkerDependencies> = {}) {
    this.deps = { ...DEFAULT_DEPS, ...deps };
    if (process.env.NODE_ENV !== 'test') {
      this.startScheduler();
    }
  }

  public startScheduler(): void {
    if (this.timer) clearInterval(this.timer);
    // Poll queue every 3 seconds; unref so it does not block node process exit
    this.timer = setInterval(() => {
      if (process.env.NODE_ENV === 'test') return;
      this.processQueue();
    }, 3000);
    if (this.timer && typeof this.timer.unref === 'function') {
      this.timer.unref();
    }
  }

  public stopScheduler(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /**
   * Recovers jobs left in `running` state from a previous process crash or restart.
   * Search jobs are marked failed to avoid repeating external LinkedIn request bursts;
   * other jobs are re-queued while retry budget remains.
   */
  public async recoverStaleRunningJobs(): Promise<number> {
    const allPending = await this.deps.jobQueueRepository.getAllPendingJobs();
    const staleRunning = allPending.filter((j: BackgroundJob) => j.status === 'running');
    const now = new Date().toISOString();

    for (const job of staleRunning) {
      const nextRetry = (job.retryCount || 0) + 1;
      job.retryCount = nextRetry;
      job.attempt = (job.attempt || 1) + 1;

      const canRequeue = job.jobType !== 'job_search_agent' && nextRetry < (job.maxAttempts || MAX_RETRIES);
      if (canRequeue) {
        job.status = 'queued';
        job.progress = 0;
        job.logs.push(`[${now}] Recovered interrupted job after restart; re-queued (attempt ${job.attempt}/${job.maxAttempts || MAX_RETRIES}).`);
      } else {
        job.status = 'failed';
        job.finishedAt = now;
        job.error = 'Job interrupted by server restart';
        job.logs.push(`[${now}] Job was interrupted by a server restart and marked as failed.`);
      }
      await this.deps.jobQueueRepository.saveBackgroundJob(job.userId, job);
    }

    this.hasRecoveredStale = true;
    return staleRunning.length;
  }

  private async processQueue(): Promise<void> {
    if (this.isProcessing) return;
    this.isProcessing = true;

    try {
      if (!this.hasRecoveredStale) {
        await this.recoverStaleRunningJobs();
      }
      const allPending = await this.deps.jobQueueRepository.getAllPendingJobs();
      const readyJobs = allPending.filter(
        (j: BackgroundJob) =>
          (j.status === 'queued' || j.status === 'pending') &&
          new Date(j.scheduledAt).getTime() <= Date.now()
      );

      for (const job of readyJobs) {
        await this.executeJob(job);
      }
    } catch (err) {
      console.error('Error in background job worker:', err);
    } finally {
      this.isProcessing = false;
    }
  }

  /** Executes a single background job end-to-end. Exposed for deterministic tests. */
  public async executeJob(job: BackgroundJob): Promise<void> {
    const userId = job.userId;

    try {
      job.status = 'running';
      job.startedAt = new Date().toISOString();
      job.progress = 10;
      job.error = undefined;
      job.logs.push(`[${new Date().toISOString()}] Worker assigned job (${job.jobType}). Target user scope: ${userId}`);
      await this.deps.jobQueueRepository.saveBackgroundJob(userId, job);

      const lake = await this.deps.careerLakeRepository.getUserLake(userId);

      if (
        job.jobType === 'nightly_analysis' ||
        job.jobType === 'nightly_fit_analysis' ||
        job.jobType === 'batch_job_refresh' ||
        job.jobType === 'career_analysis'
      ) {
        const audit = job.jobType === 'career_analysis' ? computeEvidenceAudit(lake) : undefined;
        if (audit) {
          job.logs.push(
            `[${new Date().toISOString()}] Career audit: ${audit.totalEvidences} evidences, health score ${audit.auditHealthScore}%.`
          );
        }

        const jobs = await this.deps.jobRepository.getJobs(userId);
        job.logs.push(`[${new Date().toISOString()}] Processing batch re-analysis for ${jobs.length} jobs.`);
        job.progress = 30;
        await this.deps.jobQueueRepository.saveBackgroundJob(userId, job);

        let analyzedCount = 0;
        let failedCount = 0;
        for (const [idx, j] of jobs.entries()) {
          try {
            await this.deps.analysisService.runFitAnalysis(userId, j.id);
            analyzedCount++;
            job.logs.push(`[${new Date().toISOString()}] Re-analyzed fit for: "${j.title}" at ${j.company}`);
          } catch (e: any) {
            failedCount++;
            job.logs.push(`[${new Date().toISOString()}] Fit analysis failed for "${j.title}": ${e.message}`);
          }
          job.progress = Math.round(30 + ((idx + 1) / Math.max(1, jobs.length)) * 60);
          await this.deps.jobQueueRepository.saveBackgroundJob(userId, job);
        }

        job.status = 'completed';
        job.progress = 100;
        job.finishedAt = new Date().toISOString();
        job.result = {
          ...(audit ? { audit } : {}),
          jobsProcessed: analyzedCount,
          jobsFailed: failedCount,
          status: failedCount ? 'partial' : 'success',
        };
        job.logs.push(`[${new Date().toISOString()}] Batch re-analysis finished: ${analyzedCount} analyzed, ${failedCount} failed.`);
        await this.deps.jobQueueRepository.saveBackgroundJob(userId, job);
      } else if (job.jobType === 'fit_recalculation') {
        const targetJobId = typeof job.payload?.jobId === 'string' ? job.payload.jobId.trim() : '';
        if (!targetJobId) {
          throw new PermanentJobError('fit_recalculation requires payload.jobId');
        }
        job.progress = 40;
        job.logs.push(`[${new Date().toISOString()}] Running fit analysis for job ${targetJobId}.`);
        await this.deps.jobQueueRepository.saveBackgroundJob(userId, job);

        const analysis = await this.deps.analysisService.runFitAnalysis(userId, targetJobId);

        job.status = 'completed';
        job.progress = 100;
        job.finishedAt = new Date().toISOString();
        job.result = {
          jobId: targetJobId,
          analysisId: analysis.id,
          overallFit: analysis.dimensions.overallFit ?? null,
        };
        job.logs.push(`[${new Date().toISOString()}] Fit recalculation completed for job ${targetJobId}.`);
        await this.deps.jobQueueRepository.saveBackgroundJob(userId, job);
      } else if (job.jobType === 'evidence_audit') {
        job.progress = 40;
        job.logs.push(`[${new Date().toISOString()}] Starting career lake integrity audit.`);
        await this.deps.jobQueueRepository.saveBackgroundJob(userId, job);

        const audit = computeEvidenceAudit(lake);

        job.progress = 80;
        job.logs.push(
          `[${new Date().toISOString()}] Audit summary: ${audit.totalEvidences} total evidences, ${audit.verifiedDirect} high-confidence, ${audit.quantitativeMetrics} with quantitative metrics.`
        );

        job.status = 'completed';
        job.progress = 100;
        job.finishedAt = new Date().toISOString();
        job.result = audit;
        job.logs.push(`[${new Date().toISOString()}] Evidence integrity audit completed with health score.`);
        await this.deps.jobQueueRepository.saveBackgroundJob(userId, job);
      } else if (job.jobType === 'document_parse') {
        job.progress = 20;
        job.logs.push(`[${new Date().toISOString()}] Starting document parsing via AI...`);
        await this.deps.jobQueueRepository.saveBackgroundJob(userId, job);

        const rawText = job.payload?.rawText;
        if (!rawText) {
          throw new PermanentJobError('No raw text provided for document parsing');
        }

        const parsedData = await this.deps.aiService.parseResumeToLake(rawText);
        job.progress = 70;
        job.logs.push(`[${new Date().toISOString()}] CV successfully parsed by AI. Inserting into Career Lake...`);
        await this.deps.jobQueueRepository.saveBackgroundJob(userId, job);

        // Grounding checks (excerpts/metrics vs. resume text), then merge into the Lake
        const { payload, report } = buildResumeImport(parsedData, rawText, job.payload?.extractionWarnings || []);
        const merge = await this.deps.careerLakeRepository.importResume(userId, payload);

        job.status = 'completed';
        job.progress = 100;
        job.finishedAt = new Date().toISOString();
        job.result = { parsed: true, ...report, merge };
        job.logs.push(`[${new Date().toISOString()}] CV successfully parsed and inserted into Career Lake.`);
        await this.deps.jobQueueRepository.saveBackgroundJob(userId, job);
      } else if (job.jobType === 'scheduled_tailor') {
        const requestedJobId = typeof job.payload?.jobId === 'string' ? job.payload.jobId.trim() : '';
        const mode: TailoringMode =
          job.payload?.mode === 'conservative' || job.payload?.mode === 'aggressive'
            ? job.payload.mode
            : 'balanced';
        const language = typeof job.payload?.language === 'string' ? job.payload.language : undefined;

        const targetJobIds: string[] = [];
        if (requestedJobId) {
          targetJobIds.push(requestedJobId);
        } else {
          const userJobs = await this.deps.jobRepository.getJobs(userId);
          for (const candidate of userJobs) {
            const [analysis, existingCv] = await Promise.all([
              this.deps.analysisRepository.getAnalysisForJob(userId, candidate.id),
              this.deps.tailoringRepository.getTailoredCVForJob(userId, candidate.id),
            ]);
            if (analysis && !existingCv && recommend(analysis).verdict === 'Sim') {
              targetJobIds.push(candidate.id);
              if (targetJobIds.length >= PLAN_LIMITS.maxAutoCv) break;
            }
          }
        }

        job.progress = 30;
        job.logs.push(`[${new Date().toISOString()}] Running scheduled tailoring for ${targetJobIds.length} job(s).`);
        await this.deps.jobQueueRepository.saveBackgroundJob(userId, job);

        const tailoredJobIds: string[] = [];
        let failedCount = 0;
        for (const [idx, targetId] of targetJobIds.entries()) {
          try {
            await this.deps.tailoringService.generateTailoredCV(userId, targetId, mode, language);
            tailoredJobIds.push(targetId);
            job.logs.push(`[${new Date().toISOString()}] Tailored CV generated for job ${targetId} (${mode}).`);
          } catch (e: any) {
            failedCount++;
            job.logs.push(`[${new Date().toISOString()}] Tailoring failed for job ${targetId}: ${e.message}`);
          }
          job.progress = Math.round(30 + ((idx + 1) / Math.max(1, targetJobIds.length)) * 60);
          await this.deps.jobQueueRepository.saveBackgroundJob(userId, job);
        }

        job.status = 'completed';
        job.progress = 100;
        job.finishedAt = new Date().toISOString();
        job.result = {
          tailoredCount: tailoredJobIds.length,
          failedCount,
          tailoredJobIds,
        };
        job.logs.push(`[${new Date().toISOString()}] Scheduled tailoring finished: ${tailoredJobIds.length} generated, ${failedCount} failed.`);
        await this.deps.jobQueueRepository.saveBackgroundJob(userId, job);
      } else if (job.jobType === 'job_search_agent') {
        job.progress = 5;
        const plan = job.payload?.plan ? sanitizePlan(job.payload.plan) : planFromLegacyAgent(job.payload);
        if (!plan.terms.length) throw new PermanentJobError('A busca não tem termos.');
        const log = async (message: string) => {
          job.logs.push(`[${new Date().toISOString()}] ${message}`);
          job.progress = Math.min(95, job.progress + 2);
          await this.deps.jobQueueRepository.saveBackgroundJob(userId, job);
        };
        await log(
          `Plano: ${plan.terms.length} termos × ${plan.locations.length} locais, últimos ${plan.postedWithinDays} dias, meta de ${plan.targetResults} vagas.`
        );

        const existingJobs = await this.deps.jobRepository.getJobs(userId);
        const { items, discarded, alreadySavedJobIds, stats } = await runPlanSearch(plan, lake, existingJobs, {
          scraper: new JobScraperService(),
          screen: screenJobPostings,
          verify: verifyRuleClaims,
          ai: this.deps.aiService,
          log,
        });

        // Every kept job is saved (analyzed or not), in ranking order
        const rankedJobIds: string[] = [];
        const toTailor: string[] = [];
        for (const item of items) {
          const now = new Date().toISOString();
          const saved = {
            ...item.job,
            searchMeta: { ...item.job.searchMeta, searchRunId: job.id },
            id: `job_${randomUUID()}`,
            userId,
            createdAt: now,
            updatedAt: now,
          };
          await this.deps.jobRepository.saveJob(userId, saved);
          rankedJobIds.push(saved.id);
          if (item.analysis) {
            const analysis = { ...item.analysis, id: `fit_${randomUUID()}`, userId, jobId: saved.id, createdAt: now };
            await this.deps.analysisRepository.saveAnalysis(userId, analysis);
            if (recommend(analysis).verdict === 'Sim') toTailor.push(saved.id);
          }
        }

        // Tailored ATS CV for the recommended jobs
        let cvsGenerated = 0;
        if (plan.autoTailorCv && toTailor.length) {
          const batch = toTailor.slice(0, PLAN_LIMITS.maxAutoCv);
          await log(`Gerando CV ATS para ${batch.length} vagas recomendadas.`);
          for (const jobId of batch) {
            try {
              await this.deps.tailoringService.generateTailoredCV(userId, jobId, 'balanced');
              cvsGenerated++;
            } catch (e: any) {
              await log(`Não foi possível gerar o CV de uma vaga: ${e.message}`);
            }
          }
        }

        job.status = 'completed';
        job.progress = 100;
        job.finishedAt = new Date().toISOString();
        job.result = {
          prompt: job.payload?.prompt || null,
          plan,
          stats: { ...stats, saved: items.length, cvsGenerated },
          rankedJobIds,
          discarded,
          alreadySavedJobIds,
        };
        job.logs.push(
          `[${new Date().toISOString()}] Busca concluída: ${stats.searches} buscas, ${stats.cardsFound} resultados, ${stats.uniqueCards} únicos, ${stats.opened} abertas, ${stats.passed} passaram nos filtros, ${stats.analyzed} analisadas, ${cvsGenerated} CVs gerados.`
        );
        await this.deps.jobQueueRepository.saveBackgroundJob(userId, job);
      } else {
        throw new PermanentJobError(`Unsupported background job type: ${String(job.jobType)}`);
      }
    } catch (err: any) {
      console.error(`Error processing background job ${job.id}:`, err);

      // If the job was deleted concurrently, do not try to save it back
      if (err.message?.includes('Concurrency error: Background job')) {
        return;
      }

      job.retryCount = (job.retryCount || 0) + 1;
      job.error = err?.message || 'Execution error';
      job.logs.push(`[${new Date().toISOString()}] ERROR: ${job.error}`);

      // Permanent / configuration errors won't fix themselves on retry.
      // A search is not retried automatically: each attempt repeats dozens of LinkedIn requests.
      const permanent =
        err instanceof PermanentJobError ||
        job.jobType === 'job_search_agent' ||
        (err instanceof AIError && (err.code === 'AI_NOT_CONFIGURED' || err.code === 'AI_MODEL_NOT_FOUND'));

      if (!permanent && job.retryCount < MAX_RETRIES) {
        job.status = 'queued';
        job.progress = 0;
        job.logs.push(`[${new Date().toISOString()}] Re-queuing job for retry attempt ${job.retryCount + 1}/${MAX_RETRIES}`);
      } else {
        job.status = 'failed';
        job.finishedAt = new Date().toISOString();
        job.logs.push(`[${new Date().toISOString()}] Job marked as failed after ${job.retryCount} attempt(s).`);
      }

      try {
        await this.deps.jobQueueRepository.saveBackgroundJob(userId, job);
      } catch (saveErr) {
        console.error(`Failed to save error state for job ${job.id}:`, saveErr);
      }
    }
  }
}

export const worker = new BackgroundWorker();
