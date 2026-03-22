import https from 'https';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

const PIPER_VERSION = '2023.11.14-2';
const PIPER_BASE_URL = 'https://github.com/rhasspy/piper/releases/download';

const MODELS = [
    {
        lang: 'en',
        name: 'en_US-lessac-medium',
        url: 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/en/en_US/lessac/medium/en_US-lessac-medium.onnx'
    },
    {
        lang: 'en',
        name: 'en_US-lessac-medium',
        url: 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/en/en_US/lessac/medium/en_US-lessac-medium.onnx.json',
        isConfig: true
    },
    {
        lang: 'es',
        name: 'es_ES-sharvard-medium',
        url: 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/es/es_ES/sharvard/medium/es_ES-sharvard-medium.onnx'
    },
    {
        lang: 'es',
        name: 'es_ES-sharvard-medium',
        url: 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/es/es_ES/sharvard/medium/es_ES-sharvard-medium.onnx.json',
        isConfig: true
    }
];

async function download(url: string, dest: string, maxRedirects: number = 5): Promise<void> {
    return new Promise((resolve, reject) => {
        const client = url.startsWith('https') ? https : http;
        client.get(url, (response) => {
            // Follow redirects
            if ((response.statusCode === 301 || response.statusCode === 302) && response.headers.location) {
                if (maxRedirects <= 0) {
                    reject(new Error('Too many redirects'));
                    return;
                }
                download(response.headers.location, dest, maxRedirects - 1).then(resolve).catch(reject);
                return;
            }

            if (response.statusCode && response.statusCode >= 400) {
                reject(new Error(`HTTP ${response.statusCode} downloading ${url}`));
                return;
            }

            const file = fs.createWriteStream(dest);
            response.pipe(file);
            file.on('finish', () => {
                file.close();
                resolve();
            });
            file.on('error', (err) => {
                fs.unlink(dest, () => { });
                reject(err);
            });
        }).on('error', (err) => {
            fs.unlink(dest, () => { });
            reject(err);
        });
    });
}

async function setup() {
    console.log('🚀 VideoGenFlow Setup\n');

    const binDir = path.join(process.cwd(), 'bin', 'piper');
    const modelDir = path.join(binDir, 'models');

    // Create directories
    fs.mkdirSync(binDir, { recursive: true });
    fs.mkdirSync(modelDir, { recursive: true });

    // Download Piper binary for Windows
    const piperUrl = `${PIPER_BASE_URL}/${PIPER_VERSION}/piper_windows_amd64.zip`;
    const piperZip = path.join(binDir, 'piper.zip');

    console.log('📥 Downloading Piper TTS binary...');
    await download(piperUrl, piperZip);
    console.log('✓ Downloaded Piper TTS');

    // Extract zip
    console.log('📦 Extracting Piper...');
    await execAsync(`powershell -command "Expand-Archive -Path '${piperZip}' -DestinationPath '${binDir}' -Force"`);

    // Move piper.exe to bin root
    const extractedDir = path.join(binDir, 'piper');
    if (fs.existsSync(extractedDir)) {
        const piperExe = path.join(extractedDir, 'piper.exe');
        if (fs.existsSync(piperExe)) {
            fs.renameSync(piperExe, path.join(binDir, 'piper.exe'));
        }
    }

    fs.unlinkSync(piperZip);
    console.log('✓ Extracted Piper');

    // Download voice models
    console.log('\n📥 Downloading voice models...');
    for (const model of MODELS) {
        const filename = model.isConfig ? `${model.name}.onnx.json` : `${model.name}.onnx`;
        const dest = path.join(modelDir, filename);

        console.log(`  - ${model.lang}: ${model.name}${model.isConfig ? ' (config)' : ''}`);
        await download(model.url, dest);
    }
    console.log('✓ Downloaded all voice models');

    // Create .env if it doesn't exist
    const envPath = path.join(process.cwd(), '.env');
    if (!fs.existsSync(envPath)) {
        const envExample = path.join(process.cwd(), '.env.example');
        if (fs.existsSync(envExample)) {
            fs.copyFileSync(envExample, envPath);
            console.log('\n✓ Created .env file from .env.example');
        }
    }

    // Create necessary directories
    const dirs = ['prompts', 'output', 'assets/music', 'logs', 'data'];
    for (const dir of dirs) {
        const dirPath = path.join(process.cwd(), dir);
        fs.mkdirSync(dirPath, { recursive: true });
    }
    console.log('✓ Created project directories');

    console.log('\n✅ Setup complete!\n');
    console.log('Next steps:');
    console.log('  1. Ensure ComfyUI is running at http://127.0.0.1:8188');
    console.log('  2. Ensure FFmpeg is installed and on PATH');
    console.log('  3. Create a prompt file in prompts/ (see prompts/example.json)');
    console.log('  4. Run: npm run generate -- --input prompts/example.json\n');
}

setup().catch(console.error);
