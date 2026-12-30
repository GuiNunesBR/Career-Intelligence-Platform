import { eq, and, ne } from 'drizzle-orm';
import { db } from '../db/index.js';
import { searchAgents } from '../db/schema.js';
import { randomUUID } from 'crypto';
import type { SearchPlan } from '../../src/shared/searchPlan.js';

export class SqliteSearchAgentRepository {
  async getByUserId(userId: string) {
    return db.select().from(searchAgents).where(eq(searchAgents.userId, userId));
  }

  /** Returns all active search agents configured with a recurring schedule (non-manual). */
  async getActiveScheduledAgents() {
    return db
      .select()
      .from(searchAgents)
      .where(and(eq(searchAgents.isActive, true), ne(searchAgents.frequency, 'manual')));
  }

  /** Saved prompt search: the plan is what runs; roles/seniority are kept for older readers. */
  async create(userId: string, data: { name: string; prompt?: string; plan: SearchPlan; frequency?: string }) {
    const [inserted] = await db.insert(searchAgents).values({
      id: `agent_${randomUUID()}`,
      userId,
      name: data.name,
      roles: data.plan.terms,
      seniority: data.plan.preferredSeniority,
      location: data.plan.locations.map((l) => l.label).join('; '),
      mode: '',
      frequency: data.frequency || 'manual',
      prompt: data.prompt || null,
      plan: data.plan,
      isActive: true,
    }).returning();
    return inserted;
  }

  async update(id: string, userId: string, data: any) {
    const [updated] = await db.update(searchAgents).set({
      ...data,
      updatedAt: new Date().toISOString(),
      createdAt: undefined
    }).where(and(eq(searchAgents.id, id), eq(searchAgents.userId, userId))).returning();
    return updated ?? null;
  }

  async markLastRun(id: string, userId: string, ranAt: string) {
    await db
      .update(searchAgents)
      .set({ lastRunAt: ranAt, updatedAt: ranAt })
      .where(and(eq(searchAgents.id, id), eq(searchAgents.userId, userId)));
  }

  async delete(id: string, userId: string): Promise<boolean> {
    const deleted = await db
      .delete(searchAgents)
      .where(and(eq(searchAgents.id, id), eq(searchAgents.userId, userId)))
      .returning({ id: searchAgents.id });
    return deleted.length > 0;
  }
}

export const searchAgentRepository = new SqliteSearchAgentRepository();
