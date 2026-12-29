import { randomUUID } from 'crypto';
import { IAutomationRepository } from '../repositories/interfaces.js';
import { QueueService } from './queue.service.js';
import { UserAutomation, AutomationSchedule, AutomationType } from '../../src/shared/types.js';

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function resolveValidTimeZone(timeZone?: string): string {
  const candidate = (timeZone || '').trim();
  if (!candidate) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate }).format(new Date(0));
    return candidate;
  } catch {
    return 'UTC';
  }
}

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  weekday: number;
  hour: number;
  minute: number;
  second: number;
}

function getZonedParts(date: Date, timeZone: string): ZonedParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(date);
  const pick = (type: string) => parts.find((p) => p.type === type)?.value || '0';
  return {
    year: Number(pick('year')),
    month: Number(pick('month')),
    day: Number(pick('day')),
    weekday: WEEKDAY_MAP[pick('weekday')] ?? 0,
    hour: Number(pick('hour')),
    minute: Number(pick('minute')),
    second: Number(pick('second')),
  };
}

function addCalendarDays(year: number, month: number, day: number, deltaDays: number) {
  const d = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  };
}

/** Converts a wall-clock date/time in an IANA timezone to the exact UTC Date instant. */
function zonedWallTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string
): Date {
  const desiredAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let utcMs = desiredAsUtc;
  for (let i = 0; i < 3; i++) {
    const observed = getZonedParts(new Date(utcMs), timeZone);
    const observedAsUtc = Date.UTC(
      observed.year,
      observed.month - 1,
      observed.day,
      observed.hour,
      observed.minute,
      observed.second,
      0
    );
    const diff = desiredAsUtc - observedAsUtc;
    if (diff === 0) break;
    utcMs += diff;
  }
  return new Date(utcMs);
}

/** Returns the YYYY-MM-DD execution window date in the automation's configured timezone. */
export function formatExecutionWindow(date: Date, timeZone?: string): string {
  const tz = resolveValidTimeZone(timeZone);
  const { year, month, day } = getZonedParts(date, tz);
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function calculateNextRun(schedule: AutomationSchedule, fromDate: Date = new Date()): string {
  const [hours, minutes] = schedule.time.split(':').map(Number);
  const tz = resolveValidTimeZone(schedule.timezone);
  const nowParts = getZonedParts(fromDate, tz);

  if (schedule.frequency === 'daily') {
    let candidate = zonedWallTimeToUtc(nowParts.year, nowParts.month, nowParts.day, hours, minutes, tz);
    if (candidate.getTime() <= fromDate.getTime()) {
      const next = addCalendarDays(nowParts.year, nowParts.month, nowParts.day, 1);
      candidate = zonedWallTimeToUtc(next.year, next.month, next.day, hours, minutes, tz);
    }
    return candidate.toISOString();
  }

  if (schedule.frequency === 'weekly') {
    const desiredDay = schedule.dayOfWeek ?? 0; // Default Sunday
    let daysUntil = (desiredDay - nowParts.weekday + 7) % 7;
    let targetDate = addCalendarDays(nowParts.year, nowParts.month, nowParts.day, daysUntil);
    let candidate = zonedWallTimeToUtc(targetDate.year, targetDate.month, targetDate.day, hours, minutes, tz);
    if (candidate.getTime() <= fromDate.getTime()) {
      targetDate = addCalendarDays(nowParts.year, nowParts.month, nowParts.day, daysUntil + 7);
      candidate = zonedWallTimeToUtc(targetDate.year, targetDate.month, targetDate.day, hours, minutes, tz);
    }
    return candidate.toISOString();
  }

  return fromDate.toISOString();
}

export class AutomationService {
  constructor(
    private autoRepo: IAutomationRepository,
    private queue: QueueService
  ) {}

  async getAutomations(userId: string): Promise<UserAutomation[]> {
    if (!userId) throw new Error('User ID is required');
    return this.autoRepo.getAutomations(userId);
  }

  async getAutomationById(userId: string, id: string): Promise<UserAutomation | null> {
    if (!userId) throw new Error('User ID is required');
    return this.autoRepo.getAutomationById(userId, id);
  }

  async createAutomation(
    userId: string,
    data: {
      type: AutomationType;
      enabled?: boolean;
      schedule: AutomationSchedule;
    }
  ): Promise<UserAutomation> {
    if (!userId) throw new Error('User ID is required');
    const now = new Date().toISOString();
    const nextRunAt = calculateNextRun(data.schedule);

    const auto: UserAutomation = {
      id: `auto_${randomUUID()}`,
      userId,
      type: data.type,
      enabled: data.enabled !== undefined ? data.enabled : true,
      schedule: data.schedule,
      nextRunAt,
      createdAt: now,
      updatedAt: now,
    };

    return this.autoRepo.saveAutomation(userId, auto);
  }

  async updateAutomation(
    userId: string,
    id: string,
    updates: Partial<Pick<UserAutomation, 'enabled' | 'schedule'>>
  ): Promise<UserAutomation> {
    if (!userId) throw new Error('User ID is required');
    const auto = await this.autoRepo.getAutomationById(userId, id);
    if (!auto) {
      throw new Error(`Automation not found or access denied: ${id}`);
    }

    const updatedSchedule = updates.schedule ? { ...auto.schedule, ...updates.schedule } : auto.schedule;
    const nextRunAt = updates.schedule ? calculateNextRun(updatedSchedule) : auto.nextRunAt;

    const updated: UserAutomation = {
      ...auto,
      enabled: updates.enabled !== undefined ? updates.enabled : auto.enabled,
      schedule: updatedSchedule,
      nextRunAt,
      updatedAt: new Date().toISOString(),
    };

    return this.autoRepo.saveAutomation(userId, updated);
  }

  async deleteAutomation(userId: string, id: string): Promise<boolean> {
    if (!userId) throw new Error('User ID is required');
    const auto = await this.autoRepo.getAutomationById(userId, id);
    if (!auto) {
      throw new Error(`Automation not found or access denied: ${id}`);
    }
    return this.autoRepo.deleteAutomation(userId, id);
  }

  async triggerAutomation(userId: string, id: string): Promise<UserAutomation> {
    if (!userId) throw new Error('User ID is required');
    const auto = await this.autoRepo.getAutomationById(userId, id);
    if (!auto) {
      throw new Error(`Automation not found or access denied: ${id}`);
    }

    const now = new Date();
    const executionWindow = formatExecutionWindow(now, auto.schedule.timezone);
    const idempotencyKey = `${userId}:${auto.id}:${executionWindow}`;

    await this.queue.enqueueJob(userId, auto.type as any, { automationId: auto.id }, undefined, idempotencyKey);

    auto.lastRunAt = now.toISOString();
    auto.nextRunAt = calculateNextRun(auto.schedule, now);
    auto.updatedAt = now.toISOString();
    return this.autoRepo.saveAutomation(userId, auto);
  }
}
