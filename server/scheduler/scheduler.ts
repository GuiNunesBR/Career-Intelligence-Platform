import { automationRepository, queueService } from '../container.js';
import { searchAgentRepository } from '../repositories/sqlite.search_agent.repository.js';
import { calculateNextRun } from '../services/automation.service.js';
import { sanitizePlan } from '../services/job-search.service.js';

const SEARCH_FREQUENCY_MS: Record<string, number> = {
  '1h': 60 * 60 * 1000,
  '3h': 3 * 60 * 60 * 1000,
  daily: 24 * 60 * 60 * 1000,
};

export class AutomationScheduler {
  private timer: NodeJS.Timeout | null = null;
  private isChecking = false;

  constructor() {
    if (process.env.NODE_ENV !== 'test') {
      this.start();
    }
  }

  public start(): void {
    if (this.timer) clearInterval(this.timer);
    // Check automations every 10 seconds; unref so it won't block Node process shutdown
    this.timer = setInterval(() => {
      if (process.env.NODE_ENV === 'test') return;
      this.checkAutomations();
    }, 10000);
    if (this.timer && typeof this.timer.unref === 'function') {
      this.timer.unref();
    }
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Evaluates active non-manual search agents and enqueues due job_search_agent runs. */
  public async checkScheduledSearchAgents(now: Date = new Date()): Promise<number> {
    const scheduledAgents = await searchAgentRepository.getActiveScheduledAgents();
    let enqueued = 0;

    for (const agent of scheduledAgents) {
      const intervalMs = SEARCH_FREQUENCY_MS[agent.frequency];
      if (!intervalMs) continue;

      const lastRunMs = agent.lastRunAt ? Date.parse(agent.lastRunAt) : 0;
      if (lastRunMs && now.getTime() - lastRunMs < intervalMs) continue;

      const plan = agent.plan ? sanitizePlan(agent.plan as any) : null;
      if (!plan || !plan.terms.length) continue;

      // Never overlap two search runs for the same user
      const userJobs = await queueService.getJobs(agent.userId);
      const hasActiveSearch = userJobs.some(
        (j) => j.jobType === 'job_search_agent' && (j.status === 'queued' || j.status === 'running')
      );
      if (hasActiveSearch) continue;

      const bucket = Math.floor(now.getTime() / intervalMs);
      const idempotencyKey = `search_agent:${agent.userId}:${agent.id}:${bucket}`;
      await queueService.enqueueJob(
        agent.userId,
        'job_search_agent',
        { plan, prompt: agent.prompt || null, searchAgentId: agent.id, automated: true },
        undefined,
        idempotencyKey
      );
      await searchAgentRepository.markLastRun(agent.id, agent.userId, now.toISOString());
      enqueued++;
    }

    return enqueued;
  }

  public async checkAutomations(): Promise<void> {
    if (this.isChecking) return;
    this.isChecking = true;

    try {
      const activeAutomations = await automationRepository.getAllActiveAutomations();
      const now = new Date();

      for (const auto of activeAutomations) {
        if (!auto.enabled) continue;

        const nextRun = new Date(auto.nextRunAt);
        if (nextRun.getTime() <= now.getTime()) {
          // Execution window for idempotency: YYYY-MM-DD or hour
          const executionWindow = now.toISOString().slice(0, 10);
          const idempotencyKey = `${auto.userId}:${auto.id}:${executionWindow}`;

          // Enqueue job with deterministic idempotencyKey
          await queueService.enqueueJob(
            auto.userId,
            auto.type as any,
            { automationId: auto.id, automated: true },
            undefined,
            idempotencyKey
          );

          // Update lastRunAt and calculate next schedule
          auto.lastRunAt = now.toISOString();
          auto.nextRunAt = calculateNextRun(auto.schedule, now);
          auto.updatedAt = now.toISOString();
          await automationRepository.saveAutomation(auto.userId, auto);
        }
      }

      await this.checkScheduledSearchAgents(now);
    } catch (err) {
      console.error('Error in automation scheduler:', err);
    } finally {
      this.isChecking = false;
    }
  }
}

export const scheduler = new AutomationScheduler();
