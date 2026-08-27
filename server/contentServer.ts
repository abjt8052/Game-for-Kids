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
 *   POST /update   - the reasoning layer: work out which topics the child has
 *                    not met, then write new activities for them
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
  LIBRARY_JSON_SCHEMA,
  LIBRARY_SYSTEM_PROMPT,
  TOPIC_PLAN_JSON_SCHEMA,
  TOPIC_PLAN_SYSTEM_PROMPT,
  TRAJECTORY_JSON_SCHEMA,
  buildLibraryPrompt,
  buildTopicPlanPrompt,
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

/**
 * One structured-output request. Thinking is left adaptive (the default on
 * Claude Opus 5) because both of these jobs - planning topics and writing
 * activities for a five-year-old - benefit from the model working before it
 * answers.
 */
async function askForJson(
  system: string,
  prompt: string,
  schema: unknown,
): Promise<{ ok: true; payload: unknown } | { ok: false; reason: string }> {
  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      system,
      messages: [{ role: 'user', content: prompt }],
      output_config: {
        format: { type: 'json_schema', schema: schema as Record<string, unknown> },
      },
      // If a safety classifier declines the request, let the server route it
      // to another model rather than leaving a child staring at a spinner.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });

    if (response.stop_reason === 'refusal') {
      return { ok: false, reason: 'the model declined the request' };
    }

    const text = response.content
      .filter((block): block is Anthropic.Beta.BetaTextBlock => block.type === 'text')
      .map((block) => block.text)
      .join('');

    try {
      return { ok: true, payload: JSON.parse(text) as unknown };
    } catch {
      return { ok: false, reason: 'the reply was not valid JSON' };
    }
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : 'unknown error' };
  }
}

async function generateTrajectory(): Promise<GenerateResult> {
  const problems: string[] = [];

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const reply = await askForJson(
      CONTENT_SYSTEM_PROMPT,
      CONTENT_USER_PROMPT,
      TRAJECTORY_JSON_SCHEMA,
    );
    if (!reply.ok) {
      problems.push(`attempt ${attempt}: ${reply.reason}`);
      continue;
    }

    const parsed = parseTrajectory(reply.payload);
    if (!parsed.ok) {
      problems.push(`attempt ${attempt}: ${parsed.reason}`);
      continue;
    }
    if (parsed.trajectory.nodes.length < NODES_PER_MAP && attempt < MAX_ATTEMPTS) {
      // The app can top a short map up from its own library, but if the engine
      // is being paid for, it should deliver a whole map.
      problems.push(
        `attempt ${attempt}: only ${parsed.trajectory.nodes.length} of ${NODES_PER_MAP} nodes survived validation - ${parsed.warnings.join('; ')}`,
      );
      continue;
    }

    return { ok: true, trajectory: parsed.trajectory, warnings: [...problems, ...parsed.warnings] };
  }

  return { ok: false, reason: problems.join('; ') || 'generation failed' };
}

type PlannedTopic = { slug: string; title: string; category: string; why: string };

/**
 * The reasoning layer behind "Update content".
 *
 * Stage one asks the model to look at everything the child has already covered
 * and work out where the gaps are. Stage two writes activities for exactly
 * those topics. Splitting it in two is the point: asked to "generate more
 * content" in one breath, a model drifts back to trains and lions every time.
 */
async function generateLibraryUpdate(
  knownTopics: readonly string[],
): Promise<{ ok: true; payload: unknown; topics: PlannedTopic[] } | { ok: false; reason: string }> {
  const plan = await askForJson(
    TOPIC_PLAN_SYSTEM_PROMPT,
    buildTopicPlanPrompt(knownTopics),
    TOPIC_PLAN_JSON_SCHEMA,
  );
  if (!plan.ok) return { ok: false, reason: `topic planning failed: ${plan.reason}` };

  const planned = (plan.payload as { topics?: unknown }).topics;
  if (!Array.isArray(planned) || planned.length === 0) {
    return { ok: false, reason: 'the topic plan was empty' };
  }

  const known = new Set(knownTopics.map((topic) => topic.toLowerCase()));
  const topics = (planned as PlannedTopic[]).filter(
    (topic) =>
      typeof topic?.slug === 'string' &&
      topic.slug.length > 0 &&
      // Trust, but verify: a topic already covered is exactly what this call
      // exists to avoid, so drop it rather than pay to regenerate it.
      !known.has(topic.slug.toLowerCase()),
  );

  if (topics.length === 0) {
    return { ok: false, reason: 'every proposed topic was already covered' };
  }

  console.log(`[update] planned topics: ${topics.map((topic) => topic.slug).join(', ')}`);

  const written = await askForJson(
    LIBRARY_SYSTEM_PROMPT,
    buildLibraryPrompt(topics),
    LIBRARY_JSON_SCHEMA,
  );
  if (!written.ok) return { ok: false, reason: `writing activities failed: ${written.reason}` };

  // The app merges `topics` (slug -> friendly title) into its own map, so the
  // new activities can name a day after themselves.
  const titles: Record<string, string> = {};
  for (const topic of topics) {
    if (typeof topic.title === 'string' && topic.title.length > 0) titles[topic.slug] = topic.title;
  }

  const payload = written.payload as { nodes?: unknown };
  return { ok: true, payload: { nodes: payload.nodes ?? [], topics: titles }, topics };
}

/** Reads a JSON request body, with a hard cap so a bad client cannot flood us. */
async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;

  for await (const chunk of request) {
    const buffer = chunk as Buffer;
    size += buffer.length;
    if (size > 256 * 1024) return null;
    chunks.push(buffer);
  }

  if (chunks.length === 0) return null;
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    return null;
  }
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

  if (url.pathname === '/update' && request.method === 'POST') {
    void (async () => {
      const body = (await readJsonBody(request)) as { knownTopics?: unknown } | null;
      const knownTopics = Array.isArray(body?.knownTopics)
        ? body.knownTopics.filter((topic): topic is string => typeof topic === 'string')
        : [];

      console.log(`[update] asked for new topics beyond ${knownTopics.length} already covered`);
      const result = await generateLibraryUpdate(knownTopics);

      if (!result.ok) {
        console.error('[update] failed:', result.reason);
        sendJson(response, 502, { error: 'content_update_failed' });
        return;
      }

      console.log(`[update] wrote activities for ${result.topics.length} new topics`);
      sendJson(response, 200, result.payload);
    })().catch((error: unknown) => {
      console.error('[update] unexpected failure:', error);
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
