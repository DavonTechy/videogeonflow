import { exec } from 'child_process';
import { promisify } from 'util';
import logger from './logger.js';

const execAsync = promisify(exec);

export interface VramInfo {
    total_mb: number;
    used_mb: number;
    free_mb: number;
    utilization_percent: number;
}

class VramMonitor {
    private static instance: VramMonitor;

    private constructor() { }

    static getInstance(): VramMonitor {
        if (!VramMonitor.instance) {
            VramMonitor.instance = new VramMonitor();
        }
        return VramMonitor.instance;
    }

    async getVramUsage(): Promise<VramInfo> {
        try {
            const { stdout } = await execAsync(
                'nvidia-smi --query-gpu=memory.total,memory.used,memory.free --format=csv,noheader,nounits'
            );

            const [total, used, free] = stdout.trim().split(',').map(s => parseInt(s.trim(), 10));

            return {
                total_mb: total,
                used_mb: used,
                free_mb: free,
                utilization_percent: Math.round((used / total) * 100)
            };
        } catch (error) {
            logger.warn('Failed to query VRAM usage via nvidia-smi. GPU monitoring disabled.', { error });
            // Return dummy values if nvidia-smi is not available
            return {
                total_mb: 16000,
                used_mb: 0,
                free_mb: 16000,
                utilization_percent: 0
            };
        }
    }

    async waitForVram(requiredFreeMb: number, timeoutMs: number = 60000): Promise<boolean> {
        const startTime = Date.now();

        while (Date.now() - startTime < timeoutMs) {
            const vram = await this.getVramUsage();

            if (vram.free_mb >= requiredFreeMb) {
                logger.info(`VRAM available: ${vram.free_mb} MB free (required: ${requiredFreeMb} MB)`);
                return true;
            }

            logger.debug(`Waiting for VRAM: ${vram.free_mb} MB free (need ${requiredFreeMb} MB)`);
            await new Promise(resolve => setTimeout(resolve, 2000)); // Check every 2 seconds
        }

        logger.warn(`VRAM wait timeout after ${timeoutMs}ms`);
        return false;
    }

    async logVramStatus(): Promise<void> {
        const vram = await this.getVramUsage();
        logger.info(`VRAM Status: ${vram.used_mb}/${vram.total_mb} MB (${vram.utilization_percent}% used)`);
    }
}

export const vramMonitor = VramMonitor.getInstance();
