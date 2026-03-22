import fs from 'fs/promises';
import path from 'path';
import { Job } from './types.js';
import logger from './logger.js';

const DATA_DIR = './data';
const JOBS_FILE = path.join(DATA_DIR, 'jobs.json');

interface QueuedJob {
    job: Job;
    priority: number;
}

class JobQueue {
    private static instance: JobQueue;
    private queue: QueuedJob[] = [];
    private running: Map<string, Job> = new Map();
    private completed: Map<string, Job> = new Map();
    private maxConcurrent: number = 1;

    private constructor() {
        this.ensureDataDir();
        this.loadFromDisk();
    }

    static getInstance(): JobQueue {
        if (!JobQueue.instance) {
            JobQueue.instance = new JobQueue();
        }
        return JobQueue.instance;
    }

    private async ensureDataDir(): Promise<void> {
        try {
            await fs.mkdir(DATA_DIR, { recursive: true });
        } catch (error) {
            logger.error('Failed to create data directory', { error });
        }
    }

    private async loadFromDisk(): Promise<void> {
        try {
            const data = await fs.readFile(JOBS_FILE, 'utf-8');
            const jobs: Job[] = JSON.parse(data);

            for (const job of jobs) {
                if (job.status === 'pending') {
                    this.queue.push({ job, priority: 0 });
                } else if (job.status === 'running') {
                    // Reset running jobs to pending on restart (crash recovery)
                    job.status = 'pending';
                    this.queue.push({ job, priority: 0 });
                } else if (job.status === 'completed' || job.status === 'failed') {
                    this.completed.set(job.id, job);
                }
            }

            logger.info(`Loaded ${jobs.length} jobs from disk (${this.queue.length} pending)`);
        } catch (error) {
            // File doesn't exist yet, that's okay
            logger.debug('No existing jobs file found');
        }
    }

    private async saveToDisk(): Promise<void> {
        const allJobs = [
            ...this.queue.map(q => q.job),
            ...Array.from(this.running.values()),
            ...Array.from(this.completed.values())
        ];

        try {
            await fs.writeFile(JOBS_FILE, JSON.stringify(allJobs, null, 2));
        } catch (error) {
            logger.error('Failed to save jobs to disk', { error });
        }
    }

    async enqueue(job: Job, priority: number = 0): Promise<void> {
        this.queue.push({ job, priority });
        this.queue.sort((a, b) => b.priority - a.priority); // Higher priority first
        await this.saveToDisk();
        logger.info(`Job enqueued: ${job.id} (${job.project})`, { jobId: job.id });
    }

    async dequeue(): Promise<Job | null> {
        if (this.running.size >= this.maxConcurrent) {
            return null;
        }

        const queued = this.queue.shift();
        if (!queued) {
            return null;
        }

        const job = queued.job;
        job.status = 'running';
        job.started_at = new Date().toISOString();
        this.running.set(job.id, job);
        await this.saveToDisk();

        logger.info(`Job started: ${job.id}`, { jobId: job.id });
        return job;
    }

    async complete(jobId: string, outputPath?: string): Promise<void> {
        const job = this.running.get(jobId);
        if (!job) {
            logger.warn(`Attempted to complete unknown job: ${jobId}`);
            return;
        }

        job.status = 'completed';
        job.completed_at = new Date().toISOString();
        job.output_path = outputPath;
        job.progress = 100;

        this.running.delete(jobId);
        this.completed.set(jobId, job);
        await this.saveToDisk();

        logger.info(`Job completed: ${jobId}`, { jobId });
    }

    async fail(jobId: string, error: string): Promise<void> {
        const job = this.running.get(jobId);
        if (!job) {
            logger.warn(`Attempted to fail unknown job: ${jobId}`);
            return;
        }

        job.status = 'failed';
        job.completed_at = new Date().toISOString();
        job.error = error;

        this.running.delete(jobId);
        this.completed.set(jobId, job);
        await this.saveToDisk();

        logger.error(`Job failed: ${jobId}`, { jobId, error });
    }

    async updateProgress(jobId: string, progress: number, stage?: string): Promise<void> {
        const job = this.running.get(jobId);
        if (job) {
            job.progress = Math.min(100, Math.max(0, progress));
            if (stage) {
                job.current_stage = stage;
            }
            await this.saveToDisk();
        }
    }

    getJob(jobId: string): Job | undefined {
        return this.running.get(jobId) || this.completed.get(jobId) ||
            this.queue.find(q => q.job.id === jobId)?.job;
    }

    getAllJobs(): Job[] {
        return [
            ...this.queue.map(q => q.job),
            ...Array.from(this.running.values()),
            ...Array.from(this.completed.values())
        ];
    }

    getPendingCount(): number {
        return this.queue.length;
    }

    getRunningCount(): number {
        return this.running.size;
    }

    setMaxConcurrent(max: number): void {
        this.maxConcurrent = max;
    }
}

export const jobQueue = JobQueue.getInstance();
