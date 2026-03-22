import { exec } from 'child_process';
import { promisify } from 'util';
import logger from '../../core/logger.js';

const execAsync = promisify(exec);

export async function getAudioDuration(filePath: string): Promise<number> {
    try {
        const { stdout } = await execAsync(
            `ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${filePath}"`
        );
        return parseFloat(stdout.trim());
    } catch (error: any) {
        logger.error(`Failed to get audio duration for ${filePath}`, { error: error.message });
        throw error;
    }
}

export interface TimelineScene {
    scene_index: number;
    image_path: string;
    audio_path: string;
    duration: number;
    start_time: number;
    end_time: number;
}

export interface Timeline {
    scenes: TimelineScene[];
    total_duration: number;
}

export async function createTimeline(
    imagePaths: string[],
    audioPaths: string[],
    minDurationPerScene: number = 3
): Promise<Timeline> {
    const scenes: TimelineScene[] = [];
    let currentTime = 0;

    for (let i = 0; i < imagePaths.length; i++) {
        const audioDuration = await getAudioDuration(audioPaths[i]);
        const duration = Math.max(audioDuration, minDurationPerScene);

        scenes.push({
            scene_index: i,
            image_path: imagePaths[i],
            audio_path: audioPaths[i],
            duration,
            start_time: currentTime,
            end_time: currentTime + duration
        });

        currentTime += duration;
    }

    return {
        scenes,
        total_duration: currentTime
    };
}
