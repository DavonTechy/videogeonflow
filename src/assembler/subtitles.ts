import fs from 'fs/promises';
import { TimelineScene } from '../generators/voice/duration-sync.js';

export interface SubtitleEntry {
    index: number;
    start: string;
    end: string;
    text: string;
}

function formatSrtTime(seconds: number): string {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 1000);

    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export async function generateSrtFile(
    scenes: TimelineScene[],
    voiceTexts: string[],
    outputPath: string
): Promise<void> {
    const entries: SubtitleEntry[] = scenes.map((scene, i) => ({
        index: i + 1,
        start: formatSrtTime(scene.start_time),
        end: formatSrtTime(scene.end_time),
        text: voiceTexts[i] || ''
    }));

    const srtContent = entries
        .map(entry => `${entry.index}\n${entry.start} --> ${entry.end}\n${entry.text}\n`)
        .join('\n');

    await fs.writeFile(outputPath, srtContent, 'utf-8');
}

export function getSubtitleFilter(
    srtPath: string,
    fontSize: number,
    fontName: string,
    primaryColor: string,
    outlineColor: string,
    outlineWidth: number,
    marginV: number
): string {
    // Convert color names to ASS format (&HAABBGGRR)
    const colorMap: Record<string, string> = {
        'white': '&H00FFFFFF',
        'black': '&H00000000',
        'yellow': '&H0000FFFF'
    };

    const primary = colorMap[primaryColor] || '&H00FFFFFF';
    const outline = colorMap[outlineColor] || '&H00000000';

    // Escape path for FFmpeg
    const escapedPath = srtPath.replace(/\\/g, '/').replace(/:/g, '\\:');

    return `subtitles=${escapedPath}:force_style='FontName=${fontName},FontSize=${fontSize},PrimaryColour=${primary},OutlineColour=${outline},Outline=${outlineWidth},MarginV=${marginV},Alignment=2'`;
}
