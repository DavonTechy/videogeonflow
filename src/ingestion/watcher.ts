import chokidar from 'chokidar';
import path from 'path';
import { readPromptFile } from './json-reader.js';
import { jobQueue } from '../core/job-queue.js';
import logger from '../core/logger.js';

export function startFileWatcher(dirPath: string, debounceMs: number = 1000) {
    const watcher = chokidar.watch(path.join(dirPath, '*.json'), {
        persistent: true,
        ignoreInitial: false,
        awaitWriteFinish: {
            stabilityThreshold: debounceMs,
            pollInterval: 100
        }
    });

    watcher.on('add', async (filePath) => {
        try {
            logger.info(`New prompt file detected: ${path.basename(filePath)}`);
            const job = await readPromptFile(filePath);
            await jobQueue.enqueue(job);
        } catch (error: any) {
            logger.error(`Failed to process prompt file: ${filePath}`, { error: error.message });
        }
    });

    watcher.on('error', (error) => {
        logger.error('File watcher error', { error });
    });

    logger.info(`File watcher started on directory: ${dirPath}`);
    return watcher;
}
