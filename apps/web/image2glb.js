/* AgentHQ Image → 3D GLB converter (client side).
 *
 * Turns a 2D image into a real, downloadable .glb model. The image is
 * sampled into a voxel grid (with optional automatic background removal),
 * then every visible voxel face is emitted as a lit, coloured triangle and
 * packed into a valid binary glTF (GLB 2.0) file.
 *
 * The result is a genuine 3D object: it can be previewed in <model-viewer>,
 * placed in the office, and opened in Blender / any glTF tool.
 */
(function () {
  'use strict';

  const GLB_MAGIC = 0x46546c67; // 'glTF'
  const CHUNK_JSON = 0x4e4f534a; // 'JSON'
  const CHUNK_BIN = 0x004e4942; // 'BIN\0'

  // ------------------------------------------------------------ glb writer
  function createGLB(positions, normals, colors, indices) {
    const pos = new Float32Array(positions);
    const nor = new Float32Array(normals);
    const col = new Float32Array(colors);
    const idx = new Uint32Array(indices);

    const chunks = [];
    let offset = 0;
    const addView = (arr, target) => {
      const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
      const view = { buffer: 0, byteOffset: offset, byteLength: bytes.byteLength, target };
      chunks.push(bytes);
      offset += bytes.byteLength;
      const pad = (4 - (bytes.byteLength % 4)) % 4;
      if (pad) { chunks.push(new Uint8Array(pad)); offset += pad; }
      return view;
    };

    const vPos = addView(pos, 34962);
    const vNor = addView(nor, 34962);
    const vCol = addView(col, 34962);
    const vIdx = addView(idx, 34963);

    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const v = pos[i + k];
        if (v < min[k]) min[k] = v;
        if (v > max[k]) max[k] = v;
      }
    }

    const gltf = {
      asset: { version: '2.0', generator: 'AgentHQ Image→GLB' },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0, name: 'ImageModel' }],
      meshes: [{
        name: 'ImageMesh',
        primitives: [{
          attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2 },
          indices: 3,
          material: 0,
          mode: 4
        }]
      }],
      materials: [{
        name: 'VoxelMat',
        pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0.0, roughnessFactor: 0.85 },
        doubleSided: false
      }],
      accessors: [
        { bufferView: 0, componentType: 5126, count: pos.length / 3, type: 'VEC3', min, max },
        { bufferView: 1, componentType: 5126, count: nor.length / 3, type: 'VEC3' },
        { bufferView: 2, componentType: 5126, count: col.length / 3, type: 'VEC3' },
        { bufferView: 3, componentType: 5125, count: idx.length, type: 'SCALAR' }
      ],
      bufferViews: [vPos, vNor, vCol, vIdx],
      buffers: [{ byteLength: offset }]
    };

    let jsonText = JSON.stringify(gltf);
    while (jsonText.length % 4 !== 0) jsonText += ' ';
    const jsonBytes = new TextEncoder().encode(jsonText);

    const bin = new Uint8Array(offset);
    let p = 0;
    chunks.forEach((c) => { bin.set(c, p); p += c.byteLength; });

    const total = 12 + 8 + jsonBytes.byteLength + 8 + bin.byteLength;
    const ab = new ArrayBuffer(total);
    const dv = new DataView(ab);
    let o = 0;
    dv.setUint32(o, GLB_MAGIC, true); o += 4;
    dv.setUint32(o, 2, true); o += 4;
    dv.setUint32(o, total, true); o += 4;
    dv.setUint32(o, jsonBytes.byteLength, true); o += 4;
    dv.setUint32(o, CHUNK_JSON, true); o += 4;
    new Uint8Array(ab).set(jsonBytes, o); o += jsonBytes.byteLength;
    dv.setUint32(o, bin.byteLength, true); o += 4;
    dv.setUint32(o, CHUNK_BIN, true); o += 4;
    new Uint8Array(ab).set(bin, o); o += bin.byteLength;

    return new Blob([ab], { type: 'model/gltf-binary' });
  }

  // ------------------------------------------------------------ image sampling
  function gridFor(img, resolution) {
    const ratio = img.width / Math.max(1, img.height);
    let nx, ny;
    if (ratio >= 1) { nx = resolution; ny = Math.max(4, Math.round(resolution / ratio)); }
    else { ny = resolution; nx = Math.max(4, Math.round(resolution * ratio)); }
    return { nx, ny };
  }

  function samplePixels(img, nx, ny) {
    const cv = document.createElement('canvas');
    cv.width = nx;
    cv.height = ny;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.clearRect(0, 0, nx, ny);
    g.drawImage(img, 0, 0, nx, ny);
    return g.getImageData(0, 0, nx, ny).data;
  }

  // Flood-fill from the border to remove a flat backdrop (heuristic "auto key").
  function removeBackground(px, nx, ny, tolerance) {
    const tol = (tolerance || 34) * (tolerance || 34) * 3;
    const seen = new Uint8Array(nx * ny);
    const queue = [];
    const idx = (x, y) => (y * nx + x);
    // seed average of border pixels
    let br = 0, bg = 0, bb = 0, bn = 0;
    const seed = (x, y) => { const i = idx(x, y) * 4; br += px[i]; bg += px[i + 1]; bb += px[i + 2]; bn++; };
    for (let x = 0; x < nx; x++) { seed(x, 0); seed(x, ny - 1); }
    for (let y = 0; y < ny; y++) { seed(0, y); seed(nx - 1, y); }
    br /= bn; bg /= bn; bb /= bn;
    const near = (i) => {
      const dr = px[i] - br, dg = px[i + 1] - bg, db = px[i + 2] - bb;
      return dr * dr + dg * dg + db * db <= tol;
    };
    const push = (x, y) => {
      if (x < 0 || y < 0 || x >= nx || y >= ny) return;
      const k = idx(x, y);
      if (seen[k]) return;
      seen[k] = 1;
      if (near(k * 4)) { px[k * 4 + 3] = 0; queue.push([x, y]); }
    };
    for (let x = 0; x < nx; x++) { push(x, 0); push(x, ny - 1); }
    for (let y = 0; y < ny; y++) { push(0, y); push(nx - 1, y); }
    while (queue.length) {
      const [x, y] = queue.pop();
      push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1);
    }
  }

  // ------------------------------------------------------------ voxel mesher
  function buildVoxelMesh(px, nx, ny, depth, alphaThreshold) {
    const nz = Math.max(1, depth);
    const filled = new Uint8Array(nx * ny * nz);
    const cols = new Float32Array(nx * ny * 3);
    const at = (x, y, z) => (z * ny + y) * nx + x;

    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        const i = (y * nx + x) * 4;
        const a = px[i + 3];
        const r = px[i] / 255, g = px[i + 1] / 255, b = px[i + 2] / 255;
        cols[(y * nx + x) * 3] = r;
        cols[(y * nx + x) * 3 + 1] = g;
        cols[(y * nx + x) * 3 + 2] = b;
        if (a >= alphaThreshold) {
          for (let z = 0; z < nz; z++) filled[at(x, y, z)] = 1;
        }
      }
    }

    const positions = [], normals = [], colors = [], indices = [];
    let vbase = 0;
    let voxelCount = 0;

    const shadeTop = 1.0, shadeBottom = 0.55, shadeX = 0.82, shadeZ = 0.7;

    const quad = (ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, nxv, nyv, nzv, color, shade) => {
      const r = color[0] * shade, g = color[1] * shade, b = color[2] * shade;
      const verts = [
        [ax, ay, az], [bx, by, bz], [cx, cy, cz], [dx, dy, dz]
      ];
      verts.forEach(([vx, vy, vz]) => {
        positions.push(vx, vy, vz);
        normals.push(nxv, nyv, nzv);
        colors.push(r, g, b);
      });
      indices.push(vbase, vbase + 1, vbase + 2, vbase, vbase + 2, vbase + 3);
      vbase += 4;
    };

    const solid = (x, y, z) => (x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz) ? filled[at(x, y, z)] : 0;

    for (let z = 0; z < nz; z++) {
      for (let y = 0; y < ny; y++) {
        for (let x = 0; x < nx; x++) {
          if (!filled[at(x, y, z)]) continue;
          voxelCount++;
          const ci = (y * nx + x) * 3;
          const color = [cols[ci], cols[ci + 1], cols[ci + 2]];
          // +X
          if (!solid(x + 1, y, z)) quad(x + 1, y, z, x + 1, y + 1, z, x + 1, y + 1, z + 1, x + 1, y, z + 1, 1, 0, 0, color, shadeX);
          // -X
          if (!solid(x - 1, y, z)) quad(x, y, z, x, y, z + 1, x, y + 1, z + 1, x, y + 1, z, -1, 0, 0, color, shadeX);
          // +Y (top)
          if (!solid(x, y + 1, z)) quad(x, y + 1, z, x, y + 1, z + 1, x + 1, y + 1, z + 1, x + 1, y + 1, z, 0, 1, 0, color, shadeTop);
          // -Y (bottom)
          if (!solid(x, y - 1, z)) quad(x, y, z, x + 1, y, z, x + 1, y, z + 1, x, y, z + 1, 0, -1, 0, color, shadeBottom);
          // +Z (front)
          if (!solid(x, y, z + 1)) quad(x, y, z + 1, x + 1, y, z + 1, x + 1, y + 1, z + 1, x, y + 1, z + 1, 0, 0, 1, color, shadeZ);
          // -Z (back)
          if (!solid(x, y, z - 1)) quad(x, y, z, x, y + 1, z, x + 1, y + 1, z, x + 1, y, z, 0, 0, -1, color, shadeZ);
        }
      }
    }

    if (!positions.length) throw new Error('Nothing to convert — the image is fully transparent or below the alpha threshold.');

    // Centre on X/Y and sit on the floor (min Y = 0), normalise max side to 2.
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < positions.length; i += 3) {
      minX = Math.min(minX, positions[i]); maxX = Math.max(maxX, positions[i]);
      minY = Math.min(minY, positions[i + 1]); maxY = Math.max(maxY, positions[i + 1]);
      minZ = Math.min(minZ, positions[i + 2]); maxZ = Math.max(maxZ, positions[i + 2]);
    }
    const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
    const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ) || 1;
    const s = 2 / span;
    for (let i = 0; i < positions.length; i += 3) {
      positions[i] = (positions[i] - cx) * s;
      positions[i + 1] = (positions[i + 1] - minY) * s;
      positions[i + 2] = (positions[i + 2] - cz) * s;
    }

    return { positions, normals, colors, indices, voxels: voxelCount };
  }

  // ------------------------------------------------------------ public API
  function loadImage(source) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not load that image.'));
      if (source instanceof Blob || source instanceof File) {
        img.src = URL.createObjectURL(source);
      } else {
        img.src = String(source);
      }
    });
  }

  async function convert(source, options = {}) {
    const opts = Object.assign({
      resolution: 32,
      depth: 3,
      alphaThreshold: 128,
      removeBackground: true,
      backgroundTolerance: 34
    }, options);

    const drawable = source && (
      source instanceof HTMLImageElement ||
      source instanceof HTMLCanvasElement ||
      (typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap) ||
      (typeof OffscreenCanvas !== 'undefined' && source instanceof OffscreenCanvas)
    );
    const img = drawable ? source : await loadImage(source);
    const resolution = Math.max(8, Math.min(64, opts.resolution | 0));
    const nz = Math.max(1, Math.min(12, opts.depth | 0));
    const { nx, ny } = gridFor(img, resolution);
    const px = samplePixels(img, nx, ny);

    if (opts.removeBackground) removeBackground(px, nx, ny, opts.backgroundTolerance);

    const mesh = buildVoxelMesh(px, nx, ny, nz, Math.max(1, Math.min(255, opts.alphaThreshold | 0)));
    const blob = createGLB(mesh.positions, mesh.normals, mesh.colors, mesh.indices);
    return {
      blob,
      url: URL.createObjectURL(blob),
      grid: { nx, ny, nz },
      voxels: mesh.voxels,
      faces: mesh.indices.length / 6,
      bytes: blob.size
    };
  }

  function blobToDataURL(blob) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = () => reject(new Error('Could not read the GLB.'));
      fr.readAsDataURL(blob);
    });
  }

  window.Image2GLB = { convert, loadImage, blobToDataURL, createGLB };
})();
