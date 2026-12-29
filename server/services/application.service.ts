import { IApplicationRepository, IJobRepository } from '../repositories/interfaces.js';
import { Application, ApplicationStatus } from '../../src/shared/types.js';

export class ApplicationService {
  constructor(
    private appRepo: IApplicationRepository,
    private jobRepo?: IJobRepository
  ) {}

  async getApplications(userId: string): Promise<Application[]> {
    if (!userId) throw new Error('User ID is required');
    return this.appRepo.getApplications(userId);
  }

  async getApplicationById(userId: string, id: string): Promise<Application | null> {
    if (!userId) throw new Error('User ID is required');
    return this.appRepo.getApplicationById(userId, id);
  }

  async createApplication(
    userId: string,
    data: Omit<Application, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
  ): Promise<Application> {
    if (!userId) throw new Error('User ID is required');
    if (this.jobRepo) {
      const job = await this.jobRepo.getJobById(userId, data.jobId);
      if (!job) {
        throw new Error(`Job not found or access denied: ${data.jobId}`);
      }
    }
    const existing = (await this.appRepo.getApplications(userId)).find((a) => a.jobId === data.jobId);
    if (existing) {
      throw Object.assign(new Error('Já existe uma candidatura para esta vaga.'), {
        status: 409,
        code: 'APPLICATION_ALREADY_EXISTS',
      });
    }
    return this.appRepo.createApplication(userId, data);
  }

  async updateApplicationStatus(
    userId: string,
    id: string,
    status: ApplicationStatus,
    note?: string
  ): Promise<Application> {
    if (!userId) throw new Error('User ID is required');
    const updated = await this.appRepo.updateApplicationStatus(userId, id, status, note);
    if (!updated) {
      throw new Error(`Application not found or unauthorized: ${id}`);
    }
    return updated;
  }

  async deleteApplication(userId: string, id: string): Promise<boolean> {
    if (!userId) throw new Error('User ID is required');
    const deleted = await this.appRepo.deleteApplication(userId, id);
    if (!deleted) {
      throw new Error(`Application not found or unauthorized: ${id}`);
    }
    return true;
  }
}
