import { z } from 'zod';

// ============================================================================
// Core Types
// ============================================================================

export const JobStatusSchema = z.enum([
    'pending',
    'running',
    'completed',
    'failed',
    'cancelled'
]);
export type JobStatus = z.infer<typeof JobStatusSchema>;

export const SceneSchema = z.object({
    prompt: z.string(),
    negative_prompt: z.string().optional().default('blurry, low quality, distorted'),
    voice_text: z.string(),
    duration: z.number().optional(), // seconds, auto-calculated if not provided
    seed: z.number().optional()
});
export type Scene = z.infer<typeof SceneSchema>;

export const JobInputSchema = z.object({
    project: z.string(),
    language: z.enum(['en', 'es']).default('en'),
    scenes: z.array(SceneSchema).min(1),
    config_overrides: z.record(z.any()).optional(),
    background_music: z.string().optional() // path to music file
});
export type JobInput = z.infer<typeof JobInputSchema>;

export const JobSchema = JobInputSchema.extend({
    id: z.string().uuid(),
    status: JobStatusSchema,
    created_at: z.string().datetime(),
    started_at: z.string().datetime().optional(),
    completed_at: z.string().datetime().optional(),
    error: z.string().optional(),
    output_path: z.string().optional(),
    current_stage: z.string().optional(),
    progress: z.number().min(0).max(100).default(0)
});
export type Job = z.infer<typeof JobSchema>;

// ============================================================================
// Configuration Types
// ============================================================================

export const ConfigSchema = z.object({
    gpu: z.object({
        device: z.string(),
        precision: z.enum(['fp16', 'fp32']),
        xformers: z.boolean(),
        vram_limit_mb: z.number(),
        batch_size: z.number().min(1).max(16)
    }),
    comfyui: z.object({
        url: z.string().url(),
        workflow: z.string(),
        checkpoint: z.string(),
        resolution: z.object({
            width: z.number(),
            height: z.number()
        }),
        steps: z.number().min(1).max(150),
        cfg_scale: z.number(),
        sampler: z.string(),
        scheduler: z.string()
    }),
    voice: z.object({
        engine: z.literal('piper'),
        models: z.record(z.string()),
        sample_rate: z.number(),
        speed: z.number()
    }),
    video: z.object({
        fps: z.number(),
        resolution: z.object({
            width: z.number(),
            height: z.number()
        }),
        bitrate: z.string(),
        codec: z.string(),
        preset: z.string(),
        ken_burns: z.object({
            enabled: z.boolean(),
            zoom_range: z.tuple([z.number(), z.number()]),
            duration_per_image: z.number()
        }),
        transitions: z.object({
            enabled: z.boolean(),
            type: z.string(),
            duration: z.number()
        }),
        subtitles: z.object({
            enabled: z.boolean(),
            font_size: z.number(),
            font: z.string(),
            color: z.string(),
            outline_color: z.string(),
            outline_width: z.number(),
            position: z.string(),
            margin: z.number()
        }),
        music: z.object({
            enabled: z.boolean(),
            volume: z.number(),
            fade_duration: z.number()
        })
    }),
    output: z.object({
        base_dir: z.string(),
        structure: z.string(),
        platforms: z.record(z.object({
            max_duration: z.number(),
            bitrate: z.string()
        }))
    }),
    pipeline: z.object({
        max_retries: z.number(),
        retry_delay_ms: z.number(),
        timeout_per_stage_minutes: z.number(),
        concurrent_jobs: z.number()
    }),
    webhook: z.object({
        enabled: z.boolean(),
        port: z.number(),
        rate_limit: z.object({
            window_ms: z.number(),
            max_requests: z.number()
        })
    }),
    watcher: z.object({
        enabled: z.boolean(),
        debounce_ms: z.number()
    })
});
export type Config = z.infer<typeof ConfigSchema>;

// ============================================================================
// Pipeline Stage Interface
// ============================================================================

export interface PipelineStage {
    name: string;
    execute(job: Job, config: Config): Promise<void>;
}

// ============================================================================
// Generation Artifacts
// ============================================================================

export interface GeneratedImage {
    path: string;
    scene_index: number;
    seed: number;
    prompt: string;
}

export interface GeneratedAudio {
    path: string;
    scene_index: number;
    duration: number;
    text: string;
}

// Note: Timeline and TimelineScene types are defined in generators/voice/duration-sync.ts

export interface VideoExport {
    platform: string;
    path: string;
    resolution: { width: number; height: number };
    duration: number;
    file_size: number;
}

// ============================================================================
// ComfyUI Types
// ============================================================================

export interface ComfyUIPrompt {
    prompt: Record<string, any>;
    client_id?: string;
}

export interface ComfyUIResponse {
    prompt_id: string;
    number: number;
    node_errors?: Record<string, any>;
}

export interface ComfyUIHistory {
    outputs: Record<string, {
        images?: Array<{
            filename: string;
            subfolder: string;
            type: string;
        }>;
    }>;
    status: {
        status_str: string;
        completed: boolean;
    };
}
