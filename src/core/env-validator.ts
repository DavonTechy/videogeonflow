import fs from 'fs';
import path from 'path';
import logger from './logger.js';

export function validateEnv(): void {
    const requiredVars = [
        'COMFYUI_URL',
        'PIPER_PATH',
        'PIPER_MODEL_DIR'
    ];

    const missing = requiredVars.filter(v => !process.env[v]);

    if (missing.length > 0) {
        // Check if .env file exists
        const envPath = path.join(process.cwd(), '.env');
        if (!fs.existsSync(envPath)) {
            logger.warn('No .env file found. Please copy .env.example to .env and configure it.');
        }

        logger.error(`Missing required environment variables: ${missing.join(', ')}`);
        logger.info('Please check your .env file or environment configuration.');
        process.exit(1);
    }
}
