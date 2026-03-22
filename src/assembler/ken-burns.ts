import ffmpeg from 'fluent-ffmpeg';
import path from 'path';
import logger from '../core/logger.js';

export interface KenBurnsParams {
    zoom_range: [number, number];
    duration: number;
    width: number;
    height: number;
}

export async function applyKenBurns(
    inputPath: string,
    outputPath: string,
    params: KenBurnsParams
): Promise<void> {
    const [, zoomEnd] = params.zoom_range;

    // Ken Burns effect using zoompan filter
    const filter = `zoompan=z='min(zoom+0.0015,${zoomEnd})':d=${params.duration * 30}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${params.width}x${params.height},fps=30`;

    return new Promise((resolve, reject) => {
        ffmpeg(inputPath)
            .outputOptions([
                '-vf', filter,
                '-t', params.duration.toString(),
                '-c:v', 'libx264',
                '-preset', 'medium',
                '-crf', '23',
                '-pix_fmt', 'yuv420p'
            ])
            .output(outputPath)
            .on('start', (cmd) => {
                logger.debug(`FFmpeg Ken Burns: ${cmd}`);
            })
            .on('end', () => {
                logger.debug(`Ken Burns applied: ${path.basename(outputPath)}`);
                resolve();
            })
            .on('error', (error) => {
                logger.error(`Ken Burns failed: ${error.message}`);
                reject(error);
            })
            .run();
    });
}
