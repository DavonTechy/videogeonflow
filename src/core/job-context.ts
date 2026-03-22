import { GeneratedImage, GeneratedAudio } from './types.js';

/**
 * Type-safe inter-stage data store for pipeline execution.
 * Replaces unsafe `(job as any)._generated_*` casts.
 */
export interface StageArtifacts {
    images?: GeneratedImage[];
    audio?: GeneratedAudio[];
    finalVideo?: string;
}

class JobContextStore {
    private store = new Map<string, StageArtifacts>();

    getOrCreate(jobId: string): StageArtifacts {
        let ctx = this.store.get(jobId);
        if (!ctx) {
            ctx = {};
            this.store.set(jobId, ctx);
        }
        return ctx;
    }

    get(jobId: string): StageArtifacts | undefined {
        return this.store.get(jobId);
    }

    clear(jobId: string): void {
        this.store.delete(jobId);
    }
}

export const jobContext = new JobContextStore();
