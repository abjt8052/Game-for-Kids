/**
 * The Content Engine.
 *
 * A tiny HTTP service that asks Claude for a fresh Knowledge Map - five nodes
 * mixing machines, a fable, a kindness scenario and general knowledge - and
 * hands back JSON the app can play. It exists so the API key lives on a server
 * you control rather than inside a mobile bundle, where anyone with the .ipa
 * could read it.
 *
 *   ANTHROPIC_API_KEY=sk-ant-... node server/contentServer.ts
 *
 * Endpoints:
 *   GET  /health   - liveness, plus whether a key is configured
 *   POST /content  - generate (or serve a cached) Knowledge Map
 *   GET  /content  - same, for poking at it from a browser
 *
 * Two notes on the PRD's LLM settings. `temperature: 0.2` and
 * `response_format: { type: "json_object" }` are OpenAI parameters: current
 * Claude models reject `temperature` outright, and strict JSON is expressed as
 * a structured output (`output_config.format`), which is stronger - the model
 * is held to the exact puzzle schema, not merely to "some JSON".
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

import Anthropic from '@anthropic-ai/sdk';

import {
  CONTENT_SYSTEM_PROMPT,
  CONTENT_USER_PROMPT,
  TRAJECTORY_JSON_SCHEMA,
} from '../src/content/prompt.ts';
import { NODES_PER_MAP, parseTrajectory, type Trajectory } from '../src/content/schema.ts';

const PORT = Number(process.env.PORT ?? 8787);
const MODEL = process.env.CONTENT_MODEL ?? 'claude-opus-5';
const MAX_ATTEMPTS = 2;

/**
 * Optional in-memory cache. Every child opening the app does not need their own
 * generation; set CONTENT_CACHE_MS to share one pack for a while.
 */
const CACHE_MS = Number(process.env.CONTENT_CACHE_MS ?? 0);

const client = new Anthropic();

let cached: { trajectory: Trajectory; at: number } | null = null;

type GenerateResult =
  | { ok: true; trajectory: Trajectory; warnings: string[] }
  | { ok: false; reason: string };

async function generateTrajectory(): Promise<GenerateResult> {
  const problems: string[] = [];

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const response = await client.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        system: CONTENT_SYSTEM_PROMPT,
        messages: [{ role: 'user', content: CONTENT_USER_PROMPT }],
        // Structured outputs: the reply has to match the puzzle schema exactly.
        output_config: {
          format: {
            type: 'json_schema',
            schema: TRAJECTORY_JSON_SCHEMA as unknown as Record<string, unknown>,
          },
        },
        // If a safety classifier declines the request, let the server route it
        // to another model rather than leaving a child staring at a spinner.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
      });

      if (response.stop_reason === 'refusal') {
        problems.push(`attempt ${attempt}: the model declined the request`);
        continue;
      }

      const text = response.content
        .filter((block): block is Anthropic.Beta.BetaTextBlock => block.type === 'text')
        .map((block) => block.text)
        .join('');

      const parsed = parseTrajectory(text);
      if (!parsed.ok) {
        problems.push(`attempt ${attempt}: ${parsed.reason}`);
        continue;
      }
      if (parsed.trajectory.nodes.length < NODES_PER_MAP && attempt < MAX_ATTEMPTS) {
        // The app can top a short map up from its offline content, but if the
        // engine is being paid for, it should deliver a whole map.
        problems.push(
          `attempt ${attempt}: only ${parsed.trajectory.nodes.length} of ${NODES_PER_MAP} nodes survived validation - ${parsed.warnings.join('; ')}`,
        );
        continue;
      }

      return { ok: true, trajectory: parsed.trajectory, warnings: [...problems, ...parsed.warnings] };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown error';
      problems.push(`attempt ${attempt}: ${message}`);
    }
  }

  return { ok: false, reason: problems.join('; ') || 'generation failed' };
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
    // The app talks to this from a device rather than a browser origin, but
    // Expo's web target needs CORS during development.
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'cache-control': 'no-store',
  });
  response.end(payload);
}

async function handleContent(response: ServerResponse): Promise<void> {
  if (cached && CACHE_MS > 0 && Date.now() - cached.at < CACHE_MS) {
    sendJson(response, 200, cached.trajectory);
    return;
  }

  const result = await generateTrajectory();

  if (!result.ok) {
    // Deliberately vague to the client and detailed in the log: the app treats
    // every failure the same way (it plays its offline pack), and error text
    // from an API should not travel to a device.
    console.error('[content] generation failed:', result.reason);
    sendJson(response, 502, { error: 'content_generation_failed' });
    return;
  }

  if (result.warnings.length > 0) {
    console.warn('[content] recovered with warnings:', result.warnings.join('; '));
  }

  cached = { trajectory: result.trajectory, at: Date.now() };
  console.log(
    `[content] served "${result.trajectory.trajectory_name}" (${result.trajectory.nodes.length} nodes)`,
  );
  sendJson(response, 200, result.trajectory);
}

function hasCredentials(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY ?? process.env.ANTHROPIC_AUTH_TOKEN);
}

const server = createServer((request: IncomingMessage, response: ServerResponse) => {
  const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);

  if (request.method === 'OPTIONS') {
    sendJson(response, 204, {});
    return;
  }

  if (url.pathname === '/health') {
    sendJson(response, 200, { ok: true, model: MODEL, credentials: hasCredentials() });
    return;
  }

  if (url.pathname === '/content' && (request.method === 'POST' || request.method === 'GET')) {
    // The request body carries nothing the engine needs yet; drain it so the
    // socket can be reused.
    request.resume();
    handleContent(response).catch((error: unknown) => {
      console.error('[content] unexpected failure:', error);
      sendJson(response, 500, { error: 'internal_error' });
    });
    return;
  }

  sendJson(response, 404, { error: 'not_found' });
});

server.listen(PORT, () => {
  console.log(`Daily Discovery content engine listening on http://localhost:${PORT}`);
  console.log(`  model: ${MODEL}`);
  if (!hasCredentials()) {
    console.warn('  WARNING: no ANTHROPIC_API_KEY found - /content will fail until one is set.');
  }
  if (CACHE_MS > 0) {
    console.log(`  caching each pack for ${CACHE_MS}ms`);
  }
});
