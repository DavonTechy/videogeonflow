import fs from 'fs/promises';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { JobInputSchema, Job } from '../core/types.js';
import logger from '../core/logger.js';

export async function readPromptFile(filePath: string): Promise<Job> {
    try {
        const content = await fs.readFile(filePath, 'utf-8');
        const data = JSON.parse(content);

        // Validate with Zod
        const validated = JobInputSchema.parse(data);

        // Create Job from JobInput
        const job: Job = {
            ...validated,
            id: uuidv4(),
            status: 'pending',
            created_at: new Date().toISOString(),
            progress: 0
        };

        logger.info(`Loaded prompt file: ${path.basename(filePath)}`, { jobId: job.id, project: job.project });
        return job;
    } catch (error: any) {
        logger.error(`Failed to read prompt file: ${filePath}`, { error: error.message });
        throw new Error(`Invalid prompt file: ${error.message}`);
    }
}

export async function readPromptsDirectory(dirPath: string): Promise<Job[]> {
    const jobs: Job[] = [];

    try {
        const files = await fs.readdir(dirPath);
        const jsonFiles = files.filter(f => f.endsWith('.json'));

        for (const file of jsonFiles) {
            const filePath = path.join(dirPath, file);
            try {
                const job = await readPromptFile(filePath);
                jobs.push(job);
            } catch (error) {
                logger.warn(`Skipping invalid prompt file: ${file}`);
            }
        }

        logger.info(`Loaded ${jobs.length} prompt files from ${dirPath}`);
    } catch (error: any) {
        logger.error(`Failed to read prompts directory: ${dirPath}`, { error: error.message });
    }

    return jobs;
}
