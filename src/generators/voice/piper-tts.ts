import { spawn } from 'child_process';
import path from 'path';
import logger from '../../core/logger.js';

export class PiperTTS {
    private piperPath: string;
    private modelDir: string;

    constructor(piperPath: string, modelDir: string) {
        this.piperPath = piperPath;
        this.modelDir = modelDir;
    }

    async synthesize(text: string, outputPath: string, model: string): Promise<void> {
        const modelPath = path.join(this.modelDir, `${model}.onnx`);
        const configPath = path.join(this.modelDir, `${model}.onnx.json`);

        return new Promise((resolve, reject) => {
            const args = [
                '--model', modelPath,
                '--config', configPath,
                '--output_file', outputPath
            ];

            logger.debug(`Running Piper TTS: ${this.piperPath} ${args.join(' ')}`);

            const process = spawn(this.piperPath, args);

            // Write text to stdin
            process.stdin.write(text);
            process.stdin.end();

            let stderr = '';

            process.stderr.on('data', (data) => {
                stderr += data.toString();
            });

            process.on('close', (code) => {
                if (code === 0) {
                    logger.debug(`Piper TTS completed: ${path.basename(outputPath)}`);
                    resolve();
                } else {
                    reject(new Error(`Piper TTS failed with code ${code}: ${stderr}`));
                }
            });

            process.on('error', (error) => {
                reject(new Error(`Failed to spawn Piper TTS: ${error.message}`));
            });
        });
    }

    async checkAvailability(): Promise<boolean> {
        try {
            await new Promise((resolve, reject) => {
                const process = spawn(this.piperPath, ['--version']);
                process.on('close', (code) => {
                    if (code === 0) resolve(true);
                    else reject(false);
                });
                process.on('error', () => reject(false));
            });
            return true;
        } catch {
            return false;
        }
    }
}
