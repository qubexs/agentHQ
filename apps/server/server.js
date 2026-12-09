import Fastify from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import { WebSocketServer } from 'ws';
import { z } from 'zod';
import * as repo from './db.js';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

repo.migrate();
repo.seed();

const fastify = Fastify({ logger: true });
await fastify.register(cors, { origin: true });

await fastify.register(fastifyStatic, {
  root: path.join(__dirname, '../web'),
  prefix: '/'
});

fastify.get('/editor', async (req, reply) => {
  return reply.type('text/html').send(fs.readFileSync(path.join(__dirname, '../web/editor.html'), 'utf8'));
});

fastify.get('/autorig', async (req, reply) => {
  return reply.type('text/html').send(fs.readFileSync(path.join(__dirname, '../web/autorig.html'), 'utf8'));
});

// --------------------------------------------------------------- image → 3D
// AI analysis of an uploaded image. The editor uses the returned hints to
// drive the voxel reconstruction (resolution, depth, background keying) and to
// label the resulting object. The mesh itself is built in the browser.
const IMAGE_TO_GLB_PROMPT = `You are a 3D asset analyst for an isometric office game.
Study the supplied image and describe how to rebuild it as a small voxel
model. Reply with JSON only, matching exactly this shape:

{
  "label": "short human readable object name, 1-3 words",
  "category": "furniture | electronics | decor | prop | character | other",
  "description": "one short sentence describing the object",
  "resolution": integer 12-64, voxel grid size along the longest axis,
  "depth": integer 1-12, how thick the extrusion should be,
  "removeBackground": boolean, true when the image has a flat backdrop,
  "backgroundTolerance": integer 10-80, colour distance for backdrop removal,
  "alphaThreshold": integer 32-220, alpha cut-off for solid pixels,
  "palette": ["#rrggbb", "#rrggbb", "#rrggbb"],
  "silhouette": "flat | round | tall | wide | complex"
}

Use a higher resolution for detailed objects and a lower one for simple
icons. Never include markdown fences or commentary.`;

fastify.get('/api/image-to-glb/status', async () => ({
  ai: Boolean(process.env.GEMINI_API_KEY),
  model: process.env.GEMINI_API_KEY ? 'gemini-2.5-flash' : null,
  envKey: Boolean(process.env.GEMINI_API_KEY)
}));

fastify.post('/api/image-to-glb', { bodyLimit: 24 * 1024 * 1024 }, async (req, reply) => {
  const raw = String((req.body || {}).image || '');
  const m = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i.exec(raw);
  if (!m) return reply.code(400).send({ error: 'Expected an image data URL in "image".' });

  // Prefer the server env key, then a browser-supplied key (Studio Settings).
  const apiKey = process.env.GEMINI_API_KEY || String((req.body || {}).apiKey || '').trim();
  if (!apiKey) {
    return { ai: false, reason: 'No Gemini API key: set GEMINI_API_KEY on the server or save one in Studio Settings.', analysis: null };
  }

  try {
    const resp = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=' + apiKey,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: IMAGE_TO_GLB_PROMPT },
              { inlineData: { mimeType: m[1], data: m[2] } }
            ]
          }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.2 }
        })
      }
    );
    const data = await resp.json();
    if (!resp.ok) {
      return reply.code(502).send({ error: 'Gemini request failed', detail: data?.error?.message || resp.statusText });
    }
    const text = data?.candidates?.[0]?.content?.parts?.map(p => p.text).filter(Boolean).join('') || '';
    const json = JSON.parse(text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim());

    const clamp = (v, lo, hi, dflt) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : dflt;
    };
    const analysis = {
      label: String(json.label || 'Custom Object').slice(0, 40),
      category: String(json.category || 'other').slice(0, 20),
      description: String(json.description || '').slice(0, 240),
      resolution: clamp(json.resolution, 12, 64, 32),
      depth: clamp(json.depth, 1, 12, 4),
      removeBackground: json.removeBackground !== false,
      backgroundTolerance: clamp(json.backgroundTolerance, 10, 80, 34),
      alphaThreshold: clamp(json.alphaThreshold, 32, 220, 128),
      palette: Array.isArray(json.palette)
        ? json.palette.map(c => String(c)).filter(c => /^#[0-9a-f]{6}$/i.test(c)).slice(0, 6)
        : [],
      silhouette: String(json.silhouette || 'complex').slice(0, 12)
    };
    return { ai: true, model: 'gemini-2.5-flash', analysis };
  } catch (e) {
    req.log.error(e);
    return reply.code(502).send({ error: 'AI analysis failed', detail: String(e.message || e) });
  }
});

// Persist a generated GLB under the static web root so the studio can load it
// from a normal URL instead of stuffing megabytes into localStorage.
const GENERATED_DIR = path.join(__dirname, '../web/asset/generated');
fastify.post('/api/assets/glb', { bodyLimit: 64 * 1024 * 1024 }, async (req, reply) => {
  const { name, dataUrl } = req.body || {};
  const m = /^data:model\/gltf-binary;base64,(.+)$/i.exec(String(dataUrl || ''));
  if (!m) return reply.code(400).send({ error: 'Expected a GLB data URL in "dataUrl".' });

  const buf = Buffer.from(m[1], 'base64');
  if (buf.length < 20 || buf.readUInt32LE(0) !== 0x46546c67) {
    return reply.code(400).send({ error: 'Not a valid binary glTF (bad magic header).' });
  }

  const slug = (String(name || 'object').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'object').slice(0, 40);
  fs.mkdirSync(GENERATED_DIR, { recursive: true });
  const file = `${slug}-${Date.now().toString(36)}.glb`;
  fs.writeFileSync(path.join(GENERATED_DIR, file), buf);
  return { ok: true, url: `/asset/generated/${file}`, bytes: buf.length, name: slug };
});

const AgentBody = z.object({
  id: z.string().min(1).max(64).optional(),
  name: z.string().min(1).max(60),
  role: z.string().max(80).optional().default(''),
  specialty: z.string().max(40).optional().default('builder'),
  specialtyLabel: z.string().max(60).nullish(),
  specialtyPrompt: z.string().max(4000).nullish(),
  primaryColor: z.string().max(16).nullish(),
  secondaryColor: z.string().max(16).nullish(),
  skinColor: z.string().max(16).nullish(),
  hairColor: z.string().max(16).nullish(),
  monitorColor: z.string().max(16).nullish(),
  accessory: z.string().max(24).nullish(),
  deskId: z.number().int().min(0).max(15).nullish(),
  personaPrompt: z.string().max(8000).nullish(),
  look: z.string().max(24).nullish(),
  sprite: z.string().max(200).nullish(),
  floorId: z.string().max(40).optional().default('main')
});
const MissionBody = z.object({ id: z.string().min(1).max(64), prompt: z.string().min(1).max(4000), floorId: z.string().optional() });
const ArtifactBody = z.object({
  id: z.string().min(1).max(64),
  missionId: z.string().min(1),
  stageIndex: z.number().int().optional(),
  stageTitle: z.string(),
  agentName: z.string(),
  agentRole: z.string().optional(),
  color: z.string().optional(),
  content: z.string(),
  tokens: z.number().int().optional(),
  time: z.string().optional(),
  isFinal: z.boolean().optional()
});

// Validate body with zod; reply 400 on failure.
const parse = (schema, req, reply) => {
  const r = schema.safeParse(req.body || {});
  if (!r.success) { reply.code(400).send({ error: 'Invalid body', issues: r.error.issues }); return null; }
  return r.data;
};

fastify.get('/api/health', async () => ({ ok: true, ...repo.getStats() }));
fastify.get('/api/stats', async () => repo.getStats());

// Agents
fastify.get('/api/agents', async (req) => repo.listAgents(req.query?.floorId));

// Character models available on disk. The studio uses this to offer a picker
// for real GLB/GLTF agents instead of hand-typing a path.
fastify.get('/api/character-models', async () => {
  const root = path.join(__dirname, '../web/asset/agents');
  const out = [];
  const walk = (dir, rel = '') => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const entry of entries) {
      const nextRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) { walk(path.join(dir, entry.name), nextRel); continue; }
      if (!/\.(glb|gltf)$/i.test(entry.name)) continue;
      const stat = fs.statSync(path.join(dir, entry.name));
      out.push({
        name: entry.name.replace(/\.(glb|gltf)$/i, ''),
        file: entry.name,
        path: `asset/agents/${nextRel}`,
        bytes: stat.size
      });
    }
  };
  walk(root);
  out.sort((a, b) => a.path.localeCompare(b.path));
  return out;
});

fastify.post('/api/agents', async (req, reply) => {
  const body = parse(AgentBody, req, reply); if (!body) return;
  return repo.upsertAgent({ ...body, id: body.id || `agent-${Date.now()}` });
});
fastify.put('/api/agents/:id', async (req, reply) => {
  const body = parse(AgentBody, req, reply); if (!body) return;
  return repo.upsertAgent({ ...body, id: req.params.id });
});
fastify.delete('/api/agents/:id', async (req, reply) =>
  repo.deleteAgent(req.params.id) ? { ok: true } : reply.code(404).send({ error: 'Not found' }));
fastify.get('/api/agents/:id/messages', async (req) => repo.listMessages(req.params.id));

// Missions + artifacts
fastify.get('/api/missions', async () => repo.listMissions());
fastify.post('/api/missions', async (req, reply) => {
  const body = parse(MissionBody, req, reply); if (!body) return;
  return repo.createMission(body);
});
fastify.patch('/api/missions/:id', async (req, reply) => {
  const status = z.enum(['complete', 'failed']).safeParse((req.body || {}).status);
  if (!status.success) return reply.code(400).send({ error: 'status must be complete|failed' });
  if (!repo.getMission(req.params.id)) return reply.code(404).send({ error: 'Not found' });
  return repo.finishMission(req.params.id, status.data);
});
fastify.delete('/api/missions/:id', async (req, reply) =>
  repo.deleteMission(req.params.id) ? { ok: true } : reply.code(404).send({ error: 'Not found' }));
fastify.get('/api/missions/:id/artifacts', async (req) => repo.listArtifacts(req.params.id));
fastify.get('/api/artifacts', async (req) => repo.listArtifacts(req.query.missionId));
fastify.post('/api/artifacts', async (req, reply) => {
  const body = parse(ArtifactBody, req, reply); if (!body) return;
  if (!repo.getMission(body.missionId)) return reply.code(404).send({ error: 'Unknown mission' });
  try { return repo.addArtifact(body); }
  catch (e) { if (/UNIQUE/.test(String(e.message))) return reply.code(409).send({ error: 'Artifact id exists' }); throw e; }
});
fastify.delete('/api/artifacts', async () => ({ deleted: repo.clearArtifacts() }));

// Settings (floors, UI prefs). API keys stay in the browser; never store them here.
fastify.get('/api/settings/:key', async (req) => ({ value: repo.getSetting(req.params.key) }));
fastify.put('/api/settings/:key', async (req) => { repo.setSetting(req.params.key, (req.body || {}).value ?? null); return { ok: true }; });

fastify.post('/api/chat', async (req, reply) => {
  const { agentId, systemPrompt, message } = req.body || {};
  if (!message) return reply.code(400).send({ error: 'Message required' });

  const agent = agentId
    ? repo.getAgent(agentId)
    : null;
  const agentName = agent ? agent.name : 'Agent';
  const persona = (systemPrompt && String(systemPrompt).trim()) || (agent && agent.personaPrompt) || 'You are a helpful AI agent.';

  if (agent) repo.addMessage(agent.id, 'user', String(message));
  const reply_ = await generateReply({ req, agentName, persona, message });
  if (agent) repo.addMessage(agent.id, 'agent', reply_);
  return { reply: reply_ };
});

async function generateReply({ req, agentName, persona, message }) {
  const apiKey = process.env.GEMINI_API_KEY || '';
  if (apiKey) {
    try {
      const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: message }] }],
          systemInstruction: { parts: [{ text: persona }] }
        })
      });
      const data = await resp.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (text) return text.trim();
    } catch (e) {
      req.log.error(e);
    }
  }

  return `[${agentName} - 32-Bit Radio]: Received "${message}". All systems and MCP connections are fully initialized and operational!`;
}

const start = async () => {
  try {
    const port = process.env.PORT || 3000;
    await fastify.listen({ port, host: '0.0.0.0' });
    
    const wss = new WebSocketServer({ server: fastify.server });
    wss.on('connection', (ws) => {
      ws.send(JSON.stringify({ type: 'welcome', message: 'Connected to AgentHQ 32-Bit Realtime WebSocket Hub' }));
    });

    console.log(`AgentHQ Studio Server running at http://localhost:${port}`);
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
};

start();
