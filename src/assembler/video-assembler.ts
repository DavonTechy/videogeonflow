import ffmpeg from 'fluent-ffmpeg';
import path from 'path';
import fs from 'fs/promises';
import { Timeline } from '../generators/voice/duration-sync.js';
import { applyKenBurns } from './ken-burns.js';
import { generateSrtFile, getSubtitleFilter } from './subtitles.js';
import { Config } from '../core/types.js';
import logger from '../core/logger.js';

export class VideoAssembler {
    async assemble(
        timeline: Timeline,
        voiceTexts: string[],
        config: Config,
        outputDir: string,
        backgroundMusic?: string
    ): Promise<string> {
        logger.info('Starting video assembly');

        const tempDir = path.join(outputDir, 'temp');
        await fs.mkdir(tempDir, { recursive: true });

        // Step 1: Apply Ken Burns to each image
        const videoClips: string[] = [];
        for (const scene of timeline.scenes) {
            const clipPath = path.join(tempDir, `clip_${String(scene.scene_index).padStart(3, '0')}.mp4`);

            if (config.video.ken_burns.enabled) {
                await applyKenBurns(scene.image_path, clipPath, {
                    zoom_range: config.video.ken_burns.zoom_range as [number, number],
                    duration: scene.duration,
                    width: config.video.resolution.width,
                    height: config.video.resolution.height
                });
            } else {
                // Just convert image to video without Ken Burns
                await this.imageToVideo(scene.image_path, clipPath, scene.duration, config);
            }

            videoClips.push(clipPath);
        }

        // Step 2: Concatenate video clips
        const concatListPath = path.join(tempDir, 'concat.txt');
        const concatContent = videoClips.map(clip => `file '${clip.replace(/\\/g, '/')}'`).join('\n');
        await fs.writeFile(concatListPath, concatContent);

        const videoOnlyPath = path.join(tempDir, 'video_only.mp4');
        await this.concatenateVideos(concatListPath, videoOnlyPath);

        // Step 3: Merge all audio tracks
        const mergedAudioPath = path.join(tempDir, 'audio_merged.wav');
        await this.mergeAudio(timeline.scenes.map(s => s.audio_path), mergedAudioPath);

        // Step 4: Generate subtitles
        let finalVideoPath = videoOnlyPath;
        if (config.video.subtitles.enabled) {
            const srtPath = path.join(tempDir, 'subtitles.srt');
            await generateSrtFile(timeline.scenes, voiceTexts, srtPath);

            const videoWithSubsPath = path.join(tempDir, 'video_with_subs.mp4');
            await this.addSubtitles(videoOnlyPath, srtPath, videoWithSubsPath, config);
            finalVideoPath = videoWithSubsPath;
        }

        // Step 5: Add audio (voice + optional background music)
        const outputPath = path.join(outputDir, 'final', 'video.mp4');
        await fs.mkdir(path.dirname(outputPath), { recursive: true });

        await this.addAudio(finalVideoPath, mergedAudioPath, outputPath, backgroundMusic, config);

        // Clean up temp directory
        try {
            await fs.rm(tempDir, { recursive: true, force: true });
            logger.debug('Cleaned up temp directory');
        } catch (cleanupErr) {
            logger.warn('Failed to clean up temp directory', { error: cleanupErr });
        }

        logger.info(`Video assembly completed: ${outputPath}`);
        return outputPath;
    }

    private async imageToVideo(imagePath: string, outputPath: string, duration: number, config: Config): Promise<void> {
        return new Promise((resolve, reject) => {
            ffmpeg(imagePath)
                .loop(duration)
                .outputOptions([
                    '-t', duration.toString(),
                    '-vf', `scale=${config.video.resolution.width}:${config.video.resolution.height}`,
                    '-c:v', 'libx264',
                    '-preset', config.video.preset,
                    '-pix_fmt', 'yuv420p',
                    '-r', config.video.fps.toString()
                ])
                .output(outputPath)
                .on('end', () => resolve())
                .on('error', reject)
                .run();
        });
    }

    private async concatenateVideos(concatListPath: string, outputPath: string): Promise<void> {
        return new Promise((resolve, reject) => {
            ffmpeg()
                .input(concatListPath)
                .inputOptions(['-f', 'concat', '-safe', '0'])
                .outputOptions(['-c', 'copy'])
                .output(outputPath)
                .on('end', () => resolve())
                .on('error', reject)
                .run();
        });
    }

    private async mergeAudio(audioPaths: string[], outputPath: string): Promise<void> {
        return new Promise((resolve, reject) => {
            const cmd = ffmpeg();

            audioPaths.forEach(audioPath => {
                cmd.input(audioPath);
            });

            cmd
                .complexFilter([
                    `concat=n=${audioPaths.length}:v=0:a=1[aout]`
                ])
                .map('[aout]')
                .output(outputPath)
                .on('end', () => resolve())
                .on('error', reject)
                .run();
        });
    }

    private async addSubtitles(videoPath: string, srtPath: string, outputPath: string, config: Config): Promise<void> {
        const subtitleFilter = getSubtitleFilter(
            srtPath,
            config.video.subtitles.font_size,
            config.video.subtitles.font,
            config.video.subtitles.color,
            config.video.subtitles.outline_color,
            config.video.subtitles.outline_width,
            config.video.subtitles.margin
        );

        return new Promise((resolve, reject) => {
            ffmpeg(videoPath)
                .outputOptions(['-vf', subtitleFilter, '-c:v', 'libx264', '-preset', 'medium'])
                .output(outputPath)
                .on('end', () => resolve())
                .on('error', reject)
                .run();
        });
    }

    private async addAudio(
        videoPath: string,
        voicePath: string,
        outputPath: string,
        musicPath: string | undefined,
        config: Config
    ): Promise<void> {
        return new Promise((resolve, reject) => {
            const cmd = ffmpeg(videoPath).input(voicePath);

            if (musicPath && config.video.music.enabled) {
                cmd.input(musicPath);
                cmd.complexFilter([
                    `[1:a]volume=1.0[voice]`,
                    `[2:a]volume=${config.video.music.volume}[music]`,
                    `[voice][music]amix=inputs=2:duration=first[aout]`
                ]);
                cmd.map('[aout]');
            } else {
                cmd.audioCodec('aac');
            }

            cmd
                .videoCodec('copy')
                .outputOptions(['-b:a', '192k'])
                .output(outputPath)
                .on('end', () => resolve())
                .on('error', reject)
                .run();
        });
    }
}
