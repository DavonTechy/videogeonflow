import 'dotenv/config';
import { configManager } from './config/config-manager.js';
import { createWebhookServer } from './ingestion/webhook-server.js';
import { startFileWatcher } from './ingestion/watcher.js';
import { jobQueue } from './core/job-queue.js';
import { Pipeline } from './core/pipeline.js';
import { ImageGenerationStage, VoiceGenerationStage, VideoAssemblyStage, ExportStage } from './stages/index.js';
import logger from './core/logger.js';

import { validateEnv } from './core/env-validator.js';

async function main() {
    try {
        validateEnv();
        logger.info('Starting VideoGenFlow...');

        // Load configuration
        const config = await configManager.load();
        logger.info('Configuration loaded');

        // Initialize pipeline
        const pipeline = new Pipeline(config);
        pipeline.registerStage(new ImageGenerationStage());
        pipeline.registerStage(new VoiceGenerationStage());
        pipeline.registerStage(new VideoAssemblyStage());
        pipeline.registerStage(new ExportStage());

        jobQueue.setMaxConcurrent(config.pipeline.concurrent_jobs);

        // Start webhook server
        if (config.webhook.enabled) {
            createWebhookServer(config.webhook.port, config.webhook.rate_limit);
            logger.info(`Webhook server started on port ${config.webhook.port}`);
        }

        // Start file watcher
        if (config.watcher.enabled) {
            const promptsDir = process.env.PROMPTS_DIR || './prompts';
            startFileWatcher(promptsDir, config.watcher.debounce_ms);
            logger.info(`File watcher started on ${promptsDir}`);
        }

        // Process queue continuously
        logger.info('Queue processor started');
        while (true) {
            const job = await jobQueue.dequeue();

            if (job) {
                try {
                    logger.info(`Processing job: ${job.id} (${job.project})`);
                    await pipeline.execute(job);
                    await jobQueue.complete(job.id, job.output_path);
                    logger.info(`Job completed: ${job.id}`);
                } catch (error: any) {
                    logger.error(`Job failed: ${job.id}`, { error: error.message });
                    await jobQueue.fail(job.id, error.message);
                }
            } else {
                // No jobs, wait before checking again
                await new Promise(resolve => setTimeout(resolve, 5000));
            }
        }

    } catch (error: any) {
        logger.error('Fatal error', { error: error.message });
        process.exit(1);
    }
}

// Graceful shutdown
function shutdown(signal: string) {
    logger.info(`Received ${signal}. Shutting down gracefully...`);
    process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

main();
