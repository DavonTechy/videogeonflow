import fs from 'fs/promises';
import logger from '../../core/logger.js';

export class WorkflowBuilder {
    private templates: Map<string, any> = new Map();

    async loadTemplate(name: string, templatePath: string): Promise<void> {
        try {
            const content = await fs.readFile(templatePath, 'utf-8');
            const template = JSON.parse(content);
            this.templates.set(name, template);
            logger.info(`Loaded ComfyUI workflow template: ${name}`);
        } catch (error: any) {
            logger.error(`Failed to load workflow template: ${name}`, { error: error.message });
            throw error;
        }
    }

    buildWorkflow(
        templateName: string,
        params: {
            prompt: string;
            negative_prompt: string;
            seed: number;
            width: number;
            height: number;
            steps: number;
            cfg_scale: number;
            checkpoint: string;
            sampler?: string;
            scheduler?: string;
        }
    ): Record<string, any> {
        const template = this.templates.get(templateName);
        if (!template) {
            throw new Error(`Workflow template not found: ${templateName}`);
        }

        // Deep clone template
        const workflow = JSON.parse(JSON.stringify(template));

        // Inject parameters into workflow nodes
        // Note: Node IDs are specific to each template, this is a generic approach
        for (const nodeId in workflow) {
            const node = workflow[nodeId];

            // Update checkpoint loader
            if (node.class_type === 'CheckpointLoaderSimple') {
                node.inputs.ckpt_name = params.checkpoint;
            }

            // Update positive prompt
            if (node.class_type === 'CLIPTextEncode' && node._meta?.title?.includes('Positive')) {
                node.inputs.text = params.prompt;
            }

            // Update negative prompt
            if (node.class_type === 'CLIPTextEncode' && node._meta?.title?.includes('Negative')) {
                node.inputs.text = params.negative_prompt;
            }

            // Update KSampler
            if (node.class_type === 'KSampler' || node.class_type === 'KSamplerAdvanced') {
                node.inputs.seed = params.seed;
                node.inputs.steps = params.steps;
                node.inputs.cfg = params.cfg_scale;
                if (params.sampler) node.inputs.sampler_name = params.sampler;
                if (params.scheduler) node.inputs.scheduler = params.scheduler;
            }

            // Update Empty Latent Image (resolution)
            if (node.class_type === 'EmptyLatentImage') {
                node.inputs.width = params.width;
                node.inputs.height = params.height;
            }
        }

        return workflow;
    }

    hasTemplate(name: string): boolean {
        return this.templates.has(name);
    }
}
