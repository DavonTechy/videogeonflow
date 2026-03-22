import path from 'path';
import fs from 'fs/promises';
import { Job, Config, PipelineStage, GeneratedImage, GeneratedAudio } from '../core/types.js';
import { ComfyUIClient } from '../generators/image/comfyui-client.js';
import { WorkflowBuilder } from '../generators/image/workflow-builder.js';
import { BatchProcessor } from '../generators/image/batch-processor.js';
import { PiperTTS } from '../generators/voice/piper-tts.js';
import { createTimeline } from '../generators/voice/duration-sync.js';
import { VideoAssembler } from '../assembler/video-assembler.js';
import { createJobLogger } from '../core/logger.js';
import { jobContext } from '../core/job-context.js';
import { PlatformExporter } from '../export/platform-exporter.js';

/**
 * Helper function to generate the base output path structure for a job.
 * @param job The current job.
 * @param config The global configuration.
 * @returns The structured path segment (e.g., "project_name/2023-10-27/job_id").
 */
function getJobOutputPath(job: Job, config: Config): string {
    const date = new Date().toISOString().split('T')[0];
    return config.output.structure
        .replace('{project}', job.project)
        .replace('{date}', date)
        .replace('{job_id}', job.id);
}

// ============================================================================
// Image Generation Stage
// ============================================================================

export class ImageGenerationStage implements PipelineStage {
    name = 'image-generation';

    async execute(job: Job, config: Config): Promise<void> {
        const logger = createJobLogger(job.id, this.name);
        logger.info('Starting image generation');

        // Initialize ComfyUI client
        const client = new ComfyUIClient(config.comfyui.url);

        // Check connection
        const connected = await client.checkConnection();
        if (!connected) {
            throw new Error(`Cannot connect to ComfyUI at ${config.comfyui.url}. Ensure ComfyUI is running.`);
        }

        // Load workflow template
        const workflowBuilder = new WorkflowBuilder();
        const templatePath = path.join(process.cwd(), 'workflows', `${config.comfyui.workflow}.json`);
        await workflowBuilder.loadTemplate(config.comfyui.workflow, templatePath);

        // Process batch
        const processor = new BatchProcessor(client, workflowBuilder);
        const images = await processor.processJob(job, config);

        // Store image paths in job context for next stage
        const ctx = jobContext.getOrCreate(job.id);
        ctx.images = images;

        logger.info(`Image generation completed: ${images.length} images`);
    }
}

// ============================================================================
// Voice Generation Stage
// ============================================================================

export class VoiceGenerationStage implements PipelineStage {
    name = 'voice-generation';

    async execute(job: Job, config: Config): Promise<void> {
        const logger = createJobLogger(job.id, this.name);
        logger.info('Starting voice generation');

        const piperPath = process.env.PIPER_PATH || './bin/piper/piper.exe';
        const modelDir = process.env.PIPER_MODEL_DIR || './bin/piper/models';

        const piper = new PiperTTS(piperPath, modelDir);

        // Check Piper availability
        const available = await piper.checkAvailability();
        if (!available) {
            throw new Error(`Piper TTS not found at ${piperPath}. Run 'npm run setup' to install.`);
        }

        // Get output directory
        const outputDir = this.getOutputDir(job, config);
        await fs.mkdir(outputDir, { recursive: true });

        // Select model based on language
        const model = config.voice.models[job.language] || config.voice.models['en'];

        const audioFiles: GeneratedAudio[] = [];

        for (let i = 0; i < job.scenes.length; i++) {
            const scene = job.scenes[i];
            const audioPath = path.join(outputDir, `scene_${String(i + 1).padStart(3, '0')}.wav`);

            await piper.synthesize(scene.voice_text, audioPath, model);

            audioFiles.push({
                path: audioPath,
                scene_index: i,
                duration: 0, // Will be calculated in next stage
                text: scene.voice_text
            });

            logger.info(`Generated voice for scene ${i + 1}/${job.scenes.length}`);
        }

        // Store audio paths in job context
        const ctx = jobContext.getOrCreate(job.id);
        ctx.audio = audioFiles;

        logger.info(`Voice generation completed: ${audioFiles.length} audio files`);
    }

    private getOutputDir(job: Job, config: Config): string {
        const structure = getJobOutputPath(job, config);
        return path.join(config.output.base_dir, structure, 'audio');
    }
}

// ============================================================================
// Video Assembly Stage
// ============================================================================

export class VideoAssemblyStage implements PipelineStage {
    name = 'video-assembly';

    async execute(job: Job, config: Config): Promise<void> {
        const logger = createJobLogger(job.id, this.name);
        logger.info('Starting video assembly');

        const ctx = jobContext.getOrCreate(job.id);
        const images: GeneratedImage[] = ctx.images || [];
        const audio: GeneratedAudio[] = ctx.audio || [];

        if (images.length === 0 || audio.length === 0) {
            throw new Error('Missing generated images or audio from previous stages');
        }

        // Create timeline
        const timeline = await createTimeline(
            images.map(img => img.path),
            audio.map(aud => aud.path),
            config.video.ken_burns.duration_per_image
        );

        // Get output directory
        const outputDir = this.getOutputDir(job, config);

        // Assemble video
        const assembler = new VideoAssembler();
        const videoPath = await assembler.assemble(
            timeline,
            job.scenes.map(s => s.voice_text),
            config,
            outputDir,
            job.background_music
        );

        // Store final video path in context
        ctx.finalVideo = videoPath;

        logger.info(`Video assembly completed: ${videoPath}`);
    }

    private getOutputDir(job: Job, config: Config): string {
        const structure = getJobOutputPath(job, config);
        return path.join(config.output.base_dir, structure);
    }
}

// ============================================================================
// Export Stage
// ============================================================================

export class ExportStage implements PipelineStage {
    name = 'export';

    async execute(job: Job, config: Config): Promise<void> {
        const logger = createJobLogger(job.id, this.name);
        logger.info('Starting export');

        const ctx = jobContext.get(job.id);
        const videoPath = ctx?.finalVideo;

        if (!videoPath) {
            throw new Error('No video path found from assembly stage');
        }

        // Initialize exporter
        const exporter = new PlatformExporter();
        const baseOutputDir = path.dirname(path.dirname(videoPath)); // Go up two levels from final/video.mp4 to job root

        // Export to platforms
        const exports = await exporter.exportToPlatforms(videoPath, baseOutputDir, config);

        // Update job context with exports (optional, for future stages if any)
        // ctx.exports = exports;

        // Set the output path on the job (pointing to the exports dir or the main video)
        job.output_path = videoPath;

        // Clean up job context now that pipeline is done
        jobContext.clear(job.id);

        logger.info(`Export completed. Main video: ${videoPath}. Platform exports: ${exports.length}`);
    }
}
