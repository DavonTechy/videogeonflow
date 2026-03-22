import fs from 'fs/promises';
import path from 'path';
import yaml from 'yaml';
import { Config, ConfigSchema } from '../core/types.js';

class ConfigManager {
    private static instance: ConfigManager;
    private config: Config | null = null;

    private constructor() { }

    static getInstance(): ConfigManager {
        if (!ConfigManager.instance) {
            ConfigManager.instance = new ConfigManager();
        }
        return ConfigManager.instance;
    }

    async load(): Promise<Config> {
        if (this.config) {
            return this.config;
        }

        // Load default config
        const configPath = path.join(process.cwd(), 'src', 'config', 'default.yaml');
        const configContent = await fs.readFile(configPath, 'utf-8');
        const rawConfig = yaml.parse(configContent);

        // Merge with environment variables
        const mergedConfig = this.mergeEnvVars(rawConfig);

        // Validate with Zod
        this.config = ConfigSchema.parse(mergedConfig);
        return this.config;
    }

    private mergeEnvVars(config: any): any {
        // Override with environment variables if present
        if (process.env.COMFYUI_URL) {
            config.comfyui.url = process.env.COMFYUI_URL;
        }
        if (process.env.VRAM_LIMIT_MB) {
            config.gpu.vram_limit_mb = parseInt(process.env.VRAM_LIMIT_MB, 10);
        }
        if (process.env.WEBHOOK_PORT) {
            config.webhook.port = parseInt(process.env.WEBHOOK_PORT, 10);
        }
        if (process.env.OUTPUT_DIR) {
            config.output.base_dir = process.env.OUTPUT_DIR;
        }
        return config;
    }

    get(): Config {
        if (!this.config) {
            throw new Error('Config not loaded. Call load() first.');
        }
        return this.config;
    }

    // Allow runtime overrides for specific jobs
    override(overrides: Partial<Config>): Config {
        const base = this.get();
        return { ...base, ...overrides } as Config;
    }
}

export const configManager = ConfigManager.getInstance();
