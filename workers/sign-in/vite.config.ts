// cf builds the sign-in Worker with Vite and Cloudflare's plugin, which reads cloudflare.config.ts beside this file
// (developers.cloudflare.com/workers/vite-plugin/existing-worker/; shyden-labs/hands-on#240).
import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig } from 'vite';

export default defineConfig({ plugins: [cloudflare()] });
