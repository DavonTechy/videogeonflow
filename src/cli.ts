#!/usr/bin/env node
import 'dotenv/config';
import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import { configManager } from './config/config-manager.js';
import { jobQueue } from './core/job-queue.js';
import { Pipeline } from './core/pipeline.js';
import { readPromptFile } from './ingestion/json-reader.js';
import { createWebhookServer } from './ingestion/webhook-server.js';
import { startFileWatcher } from './ingestion/watcher.js';
import { ImageGenerationStage, VoiceGenerationStage, VideoAssemblyStage, ExportStage } from './stages/index.js';
import logger from './core/logger.js';

import { validateEnv } from './core/env-validator.js';

const program = new Command();

validateEnv();

program
    .name('videogeonflow')
    .description('Automated video generation pipeline')
    .version('1.0.0');

// Generate command
program
    .command('generate')
    .description('Generate video from prompt file')
    .option('-i, --input <path>', 'Path to prompt JSON file')
    .option('-s, --status <jobId>', 'Check status of a job')
    .option('-l, --list', 'List all jobs')
    .action(async (options) => {
        try {
            await configManager.load();

            if (options.status) {
                const job = jobQueue.getJob(options.status);
                if (!job) {
                    console.log(chalk.red(`Job not found: ${options.status}`));
                    process.exit(1);
                }
                console.log(chalk.cyan('Job Status:'));
                console.log(JSON.stringify(job, null, 2));
                process.exit(0);
            }

            if (options.list) {
                const jobs = jobQueue.getAllJobs();
                console.log(chalk.cyan(`Total jobs: ${jobs.length}`));
                console.log(chalk.cyan(`Pending: ${jobQueue.getPendingCount()}`));
                console.log(chalk.cyan(`Running: ${jobQueue.getRunningCount()}`));
                console.log('\nJobs:');
                jobs.forEach(j => {
                    const statusColor = j.status === 'completed' ? 'green' : j.status === 'failed' ? 'red' : 'yellow';
                    console.log(`  ${chalk[statusColor](j.status.padEnd(10))} ${j.id.substring(0, 8)} - ${j.project}`);
                });
                process.exit(0);
            }

            if (!options.input) {
                console.log(chalk.red('Error: --input is required'));
                program.help();
            }

            const spinner = ora('Loading prompt file...').start();
            const job = await readPromptFile(options.input);
            spinner.succeed(`Loaded prompt: ${job.project}`);

            await jobQueue.enqueue(job);
            console.log(chalk.green(`✓ Job enqueued: ${job.id}`));
            console.log(chalk.cyan(`Run 'videogeonflow generate --status ${job.id}' to check progress`));

            // Start processing
            await processQueue();

        } catch (error: any) {
            console.error(chalk.red(`Error: ${error.message}`));
            process.exit(1);
        }
    });

// Server command
program
    .command('server')
    .description('Start webhook server and file watcher')
    .action(async () => {
        try {
            const config = await configManager.load();

            console.log(chalk.cyan('Starting VideoGenFlow server...'));

            // Start webhook server
            if (config.webhook.enabled) {
                createWebhookServer(config.webhook.port, config.webhook.rate_limit);
                console.log(chalk.green(`✓ Webhook server running on port ${config.webhook.port}`));
            }

            // Start file watcher
            if (config.watcher.enabled) {
                const promptsDir = process.env.PROMPTS_DIR || './prompts';
                startFileWatcher(promptsDir, config.watcher.debounce_ms);
                console.log(chalk.green(`✓ File watcher monitoring: ${promptsDir}`));
            }

            // Start queue processor
            console.log(chalk.cyan('Queue processor started'));
            await processQueue();

        } catch (error: any) {
            console.error(chalk.red(`Error: ${error.message}`));
            process.exit(1);
        }
    });

// Queue processor
async function processQueue() {
    const config = configManager.get();
    jobQueue.setMaxConcurrent(config.pipeline.concurrent_jobs);

    const pipeline = new Pipeline(config);
    pipeline.registerStage(new ImageGenerationStage());
    pipeline.registerStage(new VoiceGenerationStage());
    pipeline.registerStage(new VideoAssemblyStage());
    pipeline.registerStage(new ExportStage());

    // Process jobs continuously
    while (true) {
        const job = await jobQueue.dequeue();

        if (job) {
            try {
                logger.info(`Processing job: ${job.id} (${job.project})`);
                await pipeline.execute(job);
                await jobQueue.complete(job.id, job.output_path);
                logger.info(`Job completed successfully: ${job.id}`);
            } catch (error: any) {
                logger.error(`Job failed: ${job.id}`, { error: error.message });
                await jobQueue.fail(job.id, error.message);
            }
        } else {
            // No jobs in queue, wait before checking again
            await new Promise(resolve => setTimeout(resolve, 5000));
        }
    }
}

// Graceful shutdown
function shutdown(signal: string) {
    logger.info(`Received ${signal}. Shutting down gracefully...`);
    process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

program.parse();
