import path from 'path';
import fs from 'fs/promises';
import { ComfyUIClient } from './comfyui-client.js';
import { WorkflowBuilder } from './workflow-builder.js';
import { Job, Config, GeneratedImage } from '../../core/types.js';
import { vramMonitor } from '../../core/vram-monitor.js';
import { createJobLogger } from '../../core/logger.js';

export class BatchProcessor {
    private client: ComfyUIClient;
    private workflowBuilder: WorkflowBuilder;

    constructor(client: ComfyUIClient, workflowBuilder: WorkflowBuilder) {
        this.client = client;
        this.workflowBuilder = workflowBuilder;
    }

    async processJob(job: Job, config: Config): Promise<GeneratedImage[]> {
        const logger = createJobLogger(job.id, 'image-generation');
        const images: GeneratedImage[] = [];

        // Create output directory
        const outputDir = this.getOutputDir(job, config);
        await fs.mkdir(outputDir, { recursive: true });

        logger.info(`Generating ${job.scenes.length} scenes with batch size ${config.gpu.batch_size}`);

        for (let i = 0; i < job.scenes.length; i++) {
            const scene = job.scenes[i];
            const seed = scene.seed || this.generateSeed();

            logger.info(`Processing scene ${i + 1}/${job.scenes.length}: "${scene.prompt.substring(0, 50)}..."`);

            // Wait for VRAM availability
            const requiredVram = 4000; // 4GB estimate for SD 1.5, adjust for SDXL
            await vramMonitor.waitForVram(requiredVram, 60000);

            // Build workflow
            const workflow = this.workflowBuilder.buildWorkflow(config.comfyui.workflow, {
                prompt: scene.prompt,
                negative_prompt: scene.negative_prompt || 'blurry, low quality',
                seed,
                width: config.comfyui.resolution.width,
                height: config.comfyui.resolution.height,
                steps: config.comfyui.steps,
                cfg_scale: config.comfyui.cfg_scale,
                checkpoint: config.comfyui.checkpoint,
                sampler: config.comfyui.sampler,
                scheduler: config.comfyui.scheduler
            });

            // Queue and wait for completion
            const promptId = await this.client.queuePrompt(workflow);
            const history = await this.client.waitForCompletion(promptId);

            // Download generated images
            for (const nodeId in history.outputs) {
                const output = history.outputs[nodeId];
                if (output.images) {
                    for (const img of output.images) {
                        const filename = `scene_${String(i + 1).padStart(3, '0')}.png`;
                        const outputPath = path.join(outputDir, filename);

                        await this.client.downloadImage(img.filename, img.subfolder, outputPath);

                        images.push({
                            path: outputPath,
                            scene_index: i,
                            seed,
                            prompt: scene.prompt
                        });

                        logger.info(`Generated image: ${filename}`);
                    }
                }
            }
        }

        logger.info(`Completed image generation: ${images.length} images`);
        return images;
    }

    private getOutputDir(job: Job, config: Config): string {
        const date = new Date().toISOString().split('T')[0];
        const structure = config.output.structure
            .replace('{project}', job.project)
            .replace('{date}', date)
            .replace('{job_id}', job.id);

        return path.join(config.output.base_dir, structure, 'images');
    }

    private generateSeed(): number {
        return Math.floor(Math.random() * 2147483647);
    }
}
