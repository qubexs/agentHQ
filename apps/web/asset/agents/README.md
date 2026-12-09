# Agent Character Assets

Each agent can use its own character asset. Two kinds are supported:

## 1. Real 3D models (GLB / GLTF)

Drop a `.glb` (or `.gltf`) file anywhere under this folder and pick it in the
**Hire / Edit Agent** modal under **3D Character Model (GLB)**. The dropdown is
populated from the server, so no path typing is needed.

```
apps/web/asset/agents/boy1.glb
apps/web/asset/agents/nova/nova.glb
```

The studio loads the model with Three.js, scales it to roughly human height,
plants its feet on the floor and renders it into the isometric office view.
The model is drawn upright (standing) and is shown at the agent's position.

## 2. 2D sprite images (PNG / WebP)

Set the agent's **Sprite Asset** field to the file name, e.g.:

```
asset/agents/claude-1.png
asset/agents/nova/sprite.png
```

Sprites are drawn ~104px tall, anchored at the agent's feet, and bob while
walking. If the file is missing the studio falls back to the built-in
procedural chibi renderer.

## Suggested structure

```
apps/web/asset/
├── agents/
│   ├── boy1.glb
│   ├── claude-1.png
│   ├── nova/
│   │   ├── nova.glb
│   │   └── sprite.png
│   └── ...
├── objects/        # desks, plants, server racks, mugs ...
└── rooms/          # floor tiles, wall panels, rugs ...
```

For sprites, a transparent background, 256x256 or taller and a front-facing
pose works best. For GLB models, keep the file reasonably small (a few MB is
ideal) so the first load stays fast; large scans work but take longer to parse.
