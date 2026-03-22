import path from 'path';
import fs from 'fs/promises';
import ffmpeg from 'fluent-ffmpeg';
import { Config, VideoExport } from '../core/types.js';
import logger from '../core/logger.js';

export class PlatformExporter {
    async exportToPlatforms(
        sourceVideoPath: string,
        outputDir: string,
        config: Config
    ): Promise<VideoExport[]> {
        const exports: VideoExport[] = [];
        const platforms = config.output.platforms;

        // Create exports directory
        const exportsDir = path.join(outputDir, 'exports');
        await fs.mkdir(exportsDir, { recursive: true });

        for (const [platformName, platformConfig] of Object.entries(platforms)) {
            const outputPath = path.join(exportsDir, `${platformName}.mp4`);

            logger.info(`Exporting for ${platformName}...`);

            try {
                await this.encode(sourceVideoPath, outputPath, platformConfig.bitrate);

                // Get file stats
                const stats = await fs.stat(outputPath);

                exports.push({
                    platform: platformName,
                    path: outputPath,
                    resolution: config.video.resolution,
                    duration: -1, // TODO: Get actual duration if needed
                    file_size: stats.size
                });

                logger.debug(`Exported ${platformName}: ${outputPath}`);
            } catch (error: any) {
                logger.error(`Failed to export for ${platformName}`, { error: error.message });
            }
        }

        return exports;
    }

    private async encode(inputPath: string, outputPath: string, bitrate: string): Promise<void> {
        return new Promise((resolve, reject) => {
            ffmpeg(inputPath)
                .outputOptions([
                    '-c:v', 'libx264',
                    '-preset', 'slow',
                    '-b:v', bitrate,
                    '-maxrate', bitrate,
                    '-bufsize', `2M`, // Approximate buffer size
                    '-c:a', 'copy' // Copy audio without re-encoding
                ])
                .output(outputPath)
                .on('end', () => resolve())
                .on('error', (err) => reject(err))
                .run();
        });
    }
}
