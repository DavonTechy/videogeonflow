import { Job, Config, PipelineStage } from './types.js';
import { createJobLogger } from './logger.js';
import { jobQueue } from './job-queue.js';
import logger from './logger.js';

export class Pipeline {
    private stages: PipelineStage[] = [];
    private config: Config;

    constructor(config: Config) {
        this.config = config;
    }

    registerStage(stage: PipelineStage): void {
        this.stages.push(stage);
        logger.info(`Registered pipeline stage: ${stage.name}`);
    }

    async execute(job: Job): Promise<void> {
        const jobLogger = createJobLogger(job.id);
        const maxRetries = this.config.pipeline.max_retries;
        const retryDelay = this.config.pipeline.retry_delay_ms;
        const timeoutMs = this.config.pipeline.timeout_per_stage_minutes * 60 * 1000;

        jobLogger.info(`Starting pipeline execution for job ${job.id} (${job.project})`);

        for (let i = 0; i < this.stages.length; i++) {
            const stage = this.stages[i];
            const stageLogger = createJobLogger(job.id, stage.name);
            const progress = Math.round((i / this.stages.length) * 100);

            await jobQueue.updateProgress(job.id, progress, stage.name);
            stageLogger.info(`Starting stage: ${stage.name}`);

            let attempt = 0;
            let success = false;

            while (attempt < maxRetries && !success) {
                attempt++;

                try {
                    // Execute stage with timeout
                    await this.executeWithTimeout(
                        () => stage.execute(job, this.config),
                        timeoutMs,
                        `Stage ${stage.name} timeout after ${this.config.pipeline.timeout_per_stage_minutes} minutes`
                    );

                    success = true;
                    stageLogger.info(`Stage completed: ${stage.name}`);
                } catch (error: any) {
                    const errorMsg = error.message || String(error);
                    stageLogger.error(`Stage failed (attempt ${attempt}/${maxRetries}): ${stage.name}`, { error: errorMsg });

                    if (attempt < maxRetries) {
                        stageLogger.info(`Retrying in ${retryDelay}ms...`);
                        await this.sleep(retryDelay);
                    } else {
                        // All retries exhausted
                        throw new Error(`Stage ${stage.name} failed after ${maxRetries} attempts: ${errorMsg}`);
                    }
                }
            }
        }

        jobLogger.info(`Pipeline execution completed for job ${job.id}`);
    }

    private async executeWithTimeout<T>(
        fn: () => Promise<T>,
        timeoutMs: number,
        timeoutMessage: string
    ): Promise<T> {
        return Promise.race([
            fn(),
            new Promise<T>((_, reject) =>
                setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs)
            )
        ]);
    }

    private sleep(ms: number): Promise<void> {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    getStages(): string[] {
        return this.stages.map(s => s.name);
    }
}
