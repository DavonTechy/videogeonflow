import express, { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { JobInputSchema, Job } from '../core/types.js';
import { jobQueue } from '../core/job-queue.js';
import logger from '../core/logger.js';

const API_KEY = process.env.WEBHOOK_API_KEY || 'your-secret-api-key-here';

// Rate limiting middleware
const rateLimitMap = new Map<string, number[]>();

function rateLimiter(windowMs: number, maxRequests: number) {
    return (req: Request, res: Response, next: NextFunction): void => {
        const ip = req.ip || 'unknown';
        const now = Date.now();
        const requests = rateLimitMap.get(ip) || [];

        // Remove old requests outside the window
        const recentRequests = requests.filter(time => now - time < windowMs);

        if (recentRequests.length >= maxRequests) {
            res.status(429).json({ error: 'Too many requests' });
            return;
        }

        recentRequests.push(now);
        rateLimitMap.set(ip, recentRequests);
        next();
    };
}

// API key authentication middleware
function apiKeyAuth(req: Request, res: Response, next: NextFunction): void {
    const providedKey = req.headers['x-api-key'];

    if (providedKey !== API_KEY) {
        res.status(401).json({ error: 'Invalid API key' });
        return;
    }

    next();
}

export function createWebhookServer(port: number, rateLimitConfig: { window_ms: number; max_requests: number }) {
    const app = express();

    app.use(express.json({ limit: '10mb' }));

    // Apply rate limiting
    app.use(rateLimiter(rateLimitConfig.window_ms, rateLimitConfig.max_requests));

    // Health check endpoint (no auth required)
    app.get('/health', (_req: Request, res: Response): void => {
        res.json({ status: 'ok', timestamp: new Date().toISOString() });
    });

    // Generate video endpoint
    app.post('/api/generate', apiKeyAuth, async (req, res) => {
        try {
            const validated = JobInputSchema.parse(req.body);

            const job: Job = {
                ...validated,
                id: uuidv4(),
                status: 'pending',
                created_at: new Date().toISOString(),
                progress: 0
            };

            await jobQueue.enqueue(job);

            logger.info(`Job enqueued via webhook: ${job.id}`, { jobId: job.id, project: job.project });

            res.status(202).json({
                job_id: job.id,
                status: 'pending',
                message: 'Job enqueued successfully'
            });
        } catch (error: any) {
            logger.error('Webhook validation error', { error: error.message });
            res.status(400).json({ error: error.message });
        }
    });

    // Get job status endpoint
    app.get('/api/status/:jobId', apiKeyAuth, (req: Request, res: Response): void => {
        const job = jobQueue.getJob(req.params.jobId);

        if (!job) {
            res.status(404).json({ error: 'Job not found' });
            return;
        }

        res.json({
            job_id: job.id,
            status: job.status,
            progress: job.progress,
            current_stage: job.current_stage,
            created_at: job.created_at,
            started_at: job.started_at,
            completed_at: job.completed_at,
            output_path: job.output_path,
            error: job.error
        });
    });

    // List all jobs endpoint
    app.get('/api/jobs', apiKeyAuth, (_req: Request, res: Response): void => {
        const jobs = jobQueue.getAllJobs();

        res.json({
            total: jobs.length,
            pending: jobQueue.getPendingCount(),
            running: jobQueue.getRunningCount(),
            jobs: jobs.map(j => ({
                job_id: j.id,
                project: j.project,
                status: j.status,
                progress: j.progress,
                created_at: j.created_at
            }))
        });
    });

    const server = app.listen(port, () => {
        logger.info(`Webhook server listening on port ${port}`);
    });

    return server;
}
