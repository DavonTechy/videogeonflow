import fetch from 'node-fetch';
import WebSocket from 'ws';
import fs from 'fs/promises';
import path from 'path';
import { ComfyUIPrompt, ComfyUIResponse, ComfyUIHistory } from '../../core/types.js';
import logger from '../../core/logger.js';

export class ComfyUIClient {
    private baseUrl: string;
    private clientId: string;

    constructor(baseUrl: string) {
        this.baseUrl = baseUrl;
        this.clientId = this.generateClientId();
    }

    private generateClientId(): string {
        return Math.random().toString(36).substring(2, 15);
    }

    async queuePrompt(workflow: Record<string, any>): Promise<string> {
        const payload: ComfyUIPrompt = {
            prompt: workflow,
            client_id: this.clientId
        };

        try {
            const response = await fetch(`${this.baseUrl}/prompt`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (!response.ok) {
                throw new Error(`ComfyUI API error: ${response.status} ${response.statusText}`);
            }

            const data = await response.json() as ComfyUIResponse;

            if (data.node_errors && Object.keys(data.node_errors).length > 0) {
                throw new Error(`ComfyUI node errors: ${JSON.stringify(data.node_errors)}`);
            }

            logger.info(`Queued prompt in ComfyUI: ${data.prompt_id}`);
            return data.prompt_id;
        } catch (error: any) {
            logger.error('Failed to queue prompt in ComfyUI', { error: error.message });
            throw error;
        }
    }

    async waitForCompletion(promptId: string, timeoutMs: number = 600000): Promise<ComfyUIHistory> {
        return new Promise((resolve, reject) => {
            const ws = new WebSocket(`${this.baseUrl.replace('http', 'ws')}/ws?clientId=${this.clientId}`);
            const timeout = setTimeout(() => {
                ws.close();
                reject(new Error(`ComfyUI execution timeout after ${timeoutMs}ms`));
            }, timeoutMs);

            ws.on('message', async (data: any) => {
                try {
                    const msg = JSON.parse(data.toString());

                    if (msg.type === 'executing' && msg.data.node === null && msg.data.prompt_id === promptId) {
                        // Execution completed
                        clearTimeout(timeout);
                        ws.close();

                        const history = await this.getHistory(promptId);
                        resolve(history);
                    }

                    if (msg.type === 'execution_error') {
                        clearTimeout(timeout);
                        ws.close();
                        reject(new Error(`ComfyUI execution error: ${JSON.stringify(msg.data)}`));
                    }
                } catch (error) {
                    logger.warn('Failed to parse WebSocket message', { error });
                }
            });

            ws.on('error', (error) => {
                clearTimeout(timeout);
                reject(error);
            });
        });
    }

    async getHistory(promptId: string): Promise<ComfyUIHistory> {
        const response = await fetch(`${this.baseUrl}/history/${promptId}`);
        const data = await response.json() as Record<string, ComfyUIHistory>;
        return data[promptId];
    }

    async downloadImage(filename: string, subfolder: string, outputPath: string): Promise<void> {
        const url = `${this.baseUrl}/view?filename=${encodeURIComponent(filename)}&subfolder=${encodeURIComponent(subfolder)}&type=output`;

        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`Failed to download image: ${response.statusText}`);
        }

        const buffer = await response.arrayBuffer();
        await fs.writeFile(outputPath, Buffer.from(buffer));
        logger.debug(`Downloaded image: ${path.basename(outputPath)}`);
    }

    async checkConnection(): Promise<boolean> {
        try {
            const response = await fetch(`${this.baseUrl}/system_stats`, { method: 'GET' });
            return response.ok;
        } catch (error) {
            return false;
        }
    }
}
