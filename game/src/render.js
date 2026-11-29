// A small purpose-built WebGL renderer: one shader for the isle's chunk meshes
// (face culling + baked face light + ambient occlusion + height fog), one for
// the sky gradient, one for the targeted block outline, one for particles.
import { AIR, BLOCK, BLOCKS, WORLD, COLORS } from './config.js';
import { mulberry32 } from './random.js';
import { atlasCanvas, tileUVRect } from './textures.js';

const FACE_UV = [
  [0, 1],
  [0, 0],
  [1, 0],
  [1, 1],
];

// Each face: outward normal, axis of the normal, four corners in CCW order
// seen from outside, and the light baked into it.
const FACES = [
  { n: [1, 0, 0], axis: 0, shade: 0.86, verts: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { n: [-1, 0, 0], axis: 0, shade: 0.78, verts: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [0, 1, 0], axis: 1, shade: 1.0, verts: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  { n: [0, -1, 0], axis: 1, shade: 0.52, verts: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], axis: 2, shade: 0.92, verts: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], axis: 2, shade: 0.72, verts: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
];

const AO_LEVELS = [0.5, 0.68, 0.85, 1.0];

// Precompute, for every face corner, the three neighbour cells that darken it.
for (const face of FACES) {
  face.ao = face.verts.map((v) => {
    const axes = [0, 1, 2].filter((a) => a !== face.axis);
    const offsets = [];
    const o1 = [...face.n];
    o1[axes[0]] += v[axes[0]] === 0 ? -1 : 1;
    const o2 = [...face.n];
    o2[axes[1]] += v[axes[1]] === 0 ? -1 : 1;
    const o3 = [...face.n];
    o3[axes[0]] += v[axes[0]] === 0 ? -1 : 1;
    o3[axes[1]] += v[axes[1]] === 0 ? -1 : 1;
    offsets.push(o1, o2, o3);
    return offsets;
  });
}

/** Build the interleaved (pos3, uv2, shade1) mesh for one chunk. */
function meshChunk(world, cx, cz) {
  const verts = [];
  const quad = new Float32Array(24); // four corners, reused per face
  const x0 = cx * WORLD.chunkSize;
  const z0 = cz * WORLD.chunkSize;
  const x1 = Math.min(world.sx, x0 + WORLD.chunkSize);
  const z1 = Math.min(world.sz, z0 + WORLD.chunkSize);
  const sx = world.sx;
  const sxsy = world.sx * world.sz; // same plane stride as World.index
  const blocks = world.blocks;

  for (let y = 0; y < world.sy; y++) {
    for (let z = z0; z < z1; z++) {
      for (let x = x0; x < x1; x++) {
        const i = x + z * sx + y * sxsy;
        const id = blocks[i];
        if (id === AIR) continue;
        const def = BLOCKS[id];
        for (let f = 0; f < 6; f++) {
          const face = FACES[f];
          const nx = x + face.n[0];
          const ny = y + face.n[1];
          const nz = z + face.n[2];
          let hidden;
          if (nx < 0 || nx >= world.sx || nz < 0 || nz >= world.sz || ny < 0 || ny >= world.sy) {
            hidden = ny < 0;
          } else {
            hidden = blocks[nx + nz * sx + ny * sxsy] !== AIR;
          }
          if (hidden) continue;

          const tile = face.n[1] === 1 ? def.tiles.top : face.n[1] === -1 ? def.tiles.bottom : def.tiles.side;
          const rect = tileUVRect(tile);

          for (let k = 0; k < 4; k++) {
            const v = face.verts[k];
            const offsets = face.ao[k];
            const s1 = world.isSolid(x + offsets[0][0], y + offsets[0][1], z + offsets[0][2]) ? 1 : 0;
            const s2 = world.isSolid(x + offsets[1][0], y + offsets[1][1], z + offsets[1][2]) ? 1 : 0;
            const s3 = world.isSolid(x + offsets[2][0], y + offsets[2][1], z + offsets[2][2]) ? 1 : 0;
            const ao = s1 && s2 ? 0 : 3 - (s1 + s2 + s3);
            const uv = FACE_UV[k];
            const base = k * 6;
            quad[base] = x + v[0];
            quad[base + 1] = y + v[1];
            quad[base + 2] = z + v[2];
            quad[base + 3] = rect.u0 + uv[0] * (rect.u1 - rect.u0);
            quad[base + 4] = rect.v0 + uv[1] * (rect.v1 - rect.v0);
            quad[base + 5] = face.shade * AO_LEVELS[ao];
          }
          // two triangles over the four corners: 6 vertices, no index buffer
          for (const corner of [0, 1, 2, 0, 2, 3]) {
            const base = corner * 6;
            verts.push(quad[base], quad[base + 1], quad[base + 2], quad[base + 3], quad[base + 4], quad[base + 5]);
          }
        }
      }
    }
  }
  return new Float32Array(verts);
}

// ---------------------------------------------------------------- scenery

/**
 * Decorative islets far beyond the playable world: pure scenery, no collision
 * and no gameplay. They give the empty sky a sense of scale and distance.
 */
function buildSkyIsles() {
  const rng = mulberry32(0x2b1e5d07);
  const isles = [
    { x: -88, y: 34, z: -60, r: 6.4, tree: true },
    { x: 98, y: 18, z: 70, r: 4.6, tree: false },
    { x: -14, y: 47, z: 122, r: 5.4, tree: false },
    { x: 64, y: -16, z: -96, r: 7.4, tree: true },
    { x: -66, y: -24, z: 44, r: 3.9, tree: false },
    { x: 128, y: 46, z: -22, r: 4.2, tree: false },
    { x: -132, y: 8, z: 8, r: 3.4, tree: false },
  ];
  const verts = [];
  for (const isle of isles) {
    const grid = new Map();
    const R = Math.ceil(isle.r) + 2;
    let crown = 0;
    for (let z = -R; z <= R; z++) {
      for (let x = -R; x <= R; x++) {
        const d = Math.hypot(x, z);
        if (d > isle.r * (0.8 + 0.4 * rng())) continue;
        const top = Math.round((isle.r - d) * 0.24) + (rng() > 0.74 ? 1 : 0);
        const depth = 2 + Math.round((1 - d / (isle.r + 0.01)) * isle.r * 0.55);
        crown = Math.max(crown, top);
        for (let y = top - depth; y <= top; y++) {
          grid.set(`${x},${y},${z}`, y === top ? BLOCK.TURF : y > top - 2 ? BLOCK.LOAM : BLOCK.CRAG);
        }
        // a crag tooth or two hanging under the islet
        if (rng() > 0.9 && depth > 2) grid.set(`${x},${top - depth - 1},${z}`, BLOCK.CRAG);
      }
    }
    if (isle.tree) {
      const trunk = 3;
      for (let y = crown + 1; y <= crown + trunk; y++) grid.set(`0,${y},0`, BLOCK.TIMBER);
      for (let dy = -1; dy <= 2; dy++) {
        const radius = dy >= 2 ? 1 : 2;
        for (let dx = -radius; dx <= radius; dx++) {
          for (let dz = -radius; dz <= radius; dz++) {
            if (dx * dx + dz * dz > radius * radius + 1) continue;
            if (dx === 0 && dz === 0 && dy < 2) continue;
            const key = `${dx},${crown + trunk + dy},${dz}`;
            if (!grid.has(key)) grid.set(key, BLOCK.LEAF);
          }
        }
      }
    }

    for (const [key, id] of grid) {
      const [lx, ly, lz] = key.split(',').map(Number);
      const def = BLOCKS[id];
      for (const face of FACES) {
        const neighbour = `${lx + face.n[0]},${ly + face.n[1]},${lz + face.n[2]}`;
        if (grid.has(neighbour)) continue;
        const tile = face.n[1] === 1 ? def.tiles.top : face.n[1] === -1 ? def.tiles.bottom : def.tiles.side;
        const rect = tileUVRect(tile);
        for (const corner of [0, 1, 2, 0, 2, 3]) {
          const v = face.verts[corner];
          const uv = FACE_UV[corner];
          verts.push(
            isle.x + lx + v[0],
            isle.y + ly + v[1],
            isle.z + lz + v[2],
            rect.u0 + uv[0] * (rect.u1 - rect.u0),
            rect.v0 + uv[1] * (rect.v1 - rect.v0),
            face.shade,
          );
        }
      }
    }
  }
  return new Float32Array(verts);
}

// ---------------------------------------------------------------- matrix math

function perspective(out, fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2);
  const nf = 1 / (near - far);
  out[0] = f / aspect;
  out[1] = 0;
  out[2] = 0;
  out[3] = 0;
  out[4] = 0;
  out[5] = f;
  out[6] = 0;
  out[7] = 0;
  out[8] = 0;
  out[9] = 0;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[12] = 0;
  out[13] = 0;
  out[14] = 2 * far * near * nf;
  out[15] = 0;
  return out;
}

function lookAt(out, eye, target) {
  let zx = eye.x - target.x;
  let zy = eye.y - target.y;
  let zz = eye.z - target.z;
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len;
  zy /= len;
  zz /= len;
  // x = up(0,1,0) cross z
  let xx = 1 * zz - 0 * zy;
  let xy = 0 * zx - 0 * zz;
  let xz = 0 * zy - 1 * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len;
  xy /= len;
  xz /= len;
  // y = z cross x
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  out[0] = xx;
  out[1] = yx;
  out[2] = zx;
  out[3] = 0;
  out[4] = xy;
  out[5] = yy;
  out[6] = zy;
  out[7] = 0;
  out[8] = xz;
  out[9] = yz;
  out[10] = zz;
  out[11] = 0;
  out[12] = -(xx * eye.x + xy * eye.y + xz * eye.z);
  out[13] = -(yx * eye.x + yy * eye.y + yz * eye.z);
  out[14] = -(zx * eye.x + zy * eye.y + zz * eye.z);
  out[15] = 1;
  return out;
}

// ---------------------------------------------------------------- shaders

const CHUNK_VS = `
attribute vec3 aPos;
attribute vec2 aUV;
attribute float aShade;
uniform mat4 uProj;
uniform mat4 uView;
varying vec2 vUV;
varying float vShade;
varying float vDist;
void main() {
  vec4 vp = uView * vec4(aPos, 1.0);
  vDist = length(vp.xyz);
  vUV = aUV;
  vShade = aShade;
  gl_Position = uProj * vp;
}`;

const CHUNK_FS = `
precision mediump float;
uniform sampler2D uAtlas;
uniform vec3 uFog;
uniform vec2 uFogRange;
varying vec2 vUV;
varying float vShade;
varying float vDist;
void main() {
  vec3 base = texture2D(uAtlas, vUV).rgb;
  float fog = smoothstep(uFogRange.x, uFogRange.y, vDist);
  gl_FragColor = vec4(mix(base * vShade, uFog, fog * 0.9), 1.0);
}`;

const SKY_VS = `
attribute vec2 aPos;
varying float vT;
varying vec2 vNdc;
void main() {
  vT = aPos.y * 0.5 + 0.5;
  vNdc = aPos;
  gl_Position = vec4(aPos, 0.999, 1.0);
}`;

const SKY_FS = `
precision mediump float;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec2 uSun;
uniform float uAspect;
varying float vT;
varying vec2 vNdc;
void main() {
  vec3 deep = vec3(0.55, 0.72, 0.86);
  vec3 col = mix(deep, uHorizon, smoothstep(0.0, 0.5, vT));
  col = mix(col, uZenith, smoothstep(0.42, 1.0, vT));
  vec2 d = (vNdc - uSun) * vec2(uAspect, 1.0);
  float glow = exp(-dot(d, d) * 9.0);
  col += vec3(1.0, 0.88, 0.68) * glow * 0.35;
  gl_FragColor = vec4(col, 1.0);
}`;

const LINE_VS = `
attribute vec3 aPos;
uniform mat4 uProj;
uniform mat4 uView;
void main() {
  gl_Position = uProj * uView * vec4(aPos, 1.0);
}`;

const LINE_FS = `
precision mediump float;
uniform vec4 uColor;
void main() {
  gl_FragColor = uColor;
}`;

const PARTICLE_VS = `
attribute vec3 aPos;
attribute vec2 aUV;
attribute vec4 aColor;
uniform mat4 uProj;
uniform mat4 uView;
varying vec2 vUV;
varying vec4 vColor;
void main() {
  vUV = aUV;
  vColor = aColor;
  gl_Position = uProj * uView * vec4(aPos, 1.0);
}`;

const PARTICLE_FS = `
precision mediump float;
uniform sampler2D uAtlas;
varying vec2 vUV;
varying vec4 vColor;
void main() {
  vec4 tex = texture2D(uAtlas, vUV);
  gl_FragColor = vec4(tex.rgb * vColor.rgb, tex.a * vColor.a);
}`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error('shader failed: ' + gl.getShaderInfoLog(shader));
  }
  return shader;
}

function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error('program failed: ' + gl.getProgramInfoLog(p));
  }
  return p;
}

// ---------------------------------------------------------------- renderer

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', {
      antialias: true,
      alpha: false,
      depth: true,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('This browser did not give us a WebGL context.');
    this.gl = gl;

    this.chunkProgram = program(gl, CHUNK_VS, CHUNK_FS);
    this.skyProgram = program(gl, SKY_VS, SKY_FS);
    this.lineProgram = program(gl, LINE_VS, LINE_FS);
    this.particleProgram = program(gl, PARTICLE_VS, PARTICLE_FS);

    this.chunkInfo = {
      aPos: gl.getAttribLocation(this.chunkProgram, 'aPos'),
      aUV: gl.getAttribLocation(this.chunkProgram, 'aUV'),
      aShade: gl.getAttribLocation(this.chunkProgram, 'aShade'),
      uProj: gl.getUniformLocation(this.chunkProgram, 'uProj'),
      uView: gl.getUniformLocation(this.chunkProgram, 'uView'),
      uAtlas: gl.getUniformLocation(this.chunkProgram, 'uAtlas'),
      uFog: gl.getUniformLocation(this.chunkProgram, 'uFog'),
      uFogRange: gl.getUniformLocation(this.chunkProgram, 'uFogRange'),
    };

    this.skyInfo = {
      aPos: gl.getAttribLocation(this.skyProgram, 'aPos'),
      uZenith: gl.getUniformLocation(this.skyProgram, 'uZenith'),
      uHorizon: gl.getUniformLocation(this.skyProgram, 'uHorizon'),
      uSun: gl.getUniformLocation(this.skyProgram, 'uSun'),
      uAspect: gl.getUniformLocation(this.skyProgram, 'uAspect'),
    };

    this.lineInfo = {
      aPos: gl.getAttribLocation(this.lineProgram, 'aPos'),
      uProj: gl.getUniformLocation(this.lineProgram, 'uProj'),
      uView: gl.getUniformLocation(this.lineProgram, 'uView'),
      uColor: gl.getUniformLocation(this.lineProgram, 'uColor'),
    };

    this.particleInfo = {
      aPos: gl.getAttribLocation(this.particleProgram, 'aPos'),
      aUV: gl.getAttribLocation(this.particleProgram, 'aUV'),
      aColor: gl.getAttribLocation(this.particleProgram, 'aColor'),
      uProj: gl.getUniformLocation(this.particleProgram, 'uProj'),
      uView: gl.getUniformLocation(this.particleProgram, 'uView'),
      uAtlas: gl.getUniformLocation(this.particleProgram, 'uAtlas'),
    };

    this.proj = new Float32Array(16);
    this.view = new Float32Array(16);
    this.chunks = new Map();

    this.initAtlas();
    this.initSky();
    this.initLine();
    this.initParticles();

    const isleData = buildSkyIsles();
    this.isleBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.isleBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, isleData, gl.STATIC_DRAW);
    this.isleCount = isleData.length / 6;

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.frontFace(gl.CCW);

    this.resize();
  }

  initAtlas() {
    const gl = this.gl;
    this.atlas = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.atlas);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasCanvas());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  initSky() {
    const gl = this.gl;
    this.skyBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  }

  initLine() {
    const gl = this.gl;
    this.lineBuffer = gl.createBuffer();
    this.lineVertices = new Float32Array(24 * 3);
  }

  initParticles() {
    const gl = this.gl;
    this.particleBuffer = gl.createBuffer();
    this.particleData = new Float32Array(0);
    this.particleCapacity = 0;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
    const height = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.gl.viewport(0, 0, width, height);
    this.aspect = width / height;
  }

  rebuildChunk(world, key) {
    const cx = key % world.chunksX;
    const cz = Math.floor(key / world.chunksX);
    const data = meshChunk(world, cx, cz);
    let entry = this.chunks.get(key);
    if (!entry) {
      entry = { buffer: this.gl.createBuffer(), count: 0 };
      this.chunks.set(key, entry);
    }
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, entry.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    entry.count = data.length / 6;
  }

  /** Push every dirty chunk into its GPU buffer, at most a few per frame. */
  refreshChunks(world, budget = 4) {
    if (world.dirty.size === 0) return;
    const keys = Array.from(world.dirty);
    const limit = Math.min(keys.length, budget);
    for (let i = 0; i < limit; i++) {
      this.rebuildChunk(world, keys[i]);
      world.dirty.delete(keys[i]);
    }
  }

  setSkyUniforms(eye, yaw, pitch, view) {
    const gl = this.gl;
    gl.useProgram(this.skyProgram);
    gl.uniform3fv(this.skyInfo.uZenith, COLORS.skyZenith);
    gl.uniform3fv(this.skyInfo.uHorizon, COLORS.skyHorizon);
    gl.uniform1f(this.skyInfo.uAspect, this.aspect);
    // project the sun direction into the sky quad's coordinates
    const sun = { x: -0.5, y: 0.42, z: -0.62 };
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const right = { x: cy, y: 0, z: -sy };
    const up = { x: sy * sp, y: cp, z: cy * sp };
    const forward = { x: -sy * cp, y: sp, z: -cy * cp };
    const vx = sun.x * right.x + sun.y * right.y + sun.z * right.z;
    const vy = sun.x * up.x + sun.y * up.y + sun.z * up.z;
    const vz = sun.x * forward.x + sun.y * forward.y + sun.z * forward.z;
    let sx = 5;
    let syNdc = 5;
    if (vz > 0.01) {
      const f = 1 / Math.tan((70 * Math.PI) / 180 / 2);
      sx = (vx / vz) * f / this.aspect;
      syNdc = (vy / vz) * f;
    }
    gl.uniform2f(this.skyInfo.uSun, Math.max(-2, Math.min(2, sx)), Math.max(-2, Math.min(2, syNdc)));
  }

  drawSky(eye, yaw, pitch) {
    const gl = this.gl;
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    this.setSkyUniforms(eye, yaw, pitch);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuffer);
    gl.enableVertexAttribArray(this.skyInfo.aPos);
    gl.vertexAttribPointer(this.skyInfo.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(this.skyInfo.aPos);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
  }

  drawHighlight(target) {
    if (!target) return;
    const gl = this.gl;
    const v = this.lineVertices;
    const x0 = target.x - 0.004;
    const y0 = target.y - 0.004;
    const z0 = target.z - 0.004;
    const x1 = target.x + 1.004;
    const y1 = target.y + 1.004;
    const z1 = target.z + 1.004;
    const edges = [
      [x0, y0, z0, x1, y0, z0], [x1, y0, z0, x1, y0, z1], [x1, y0, z1, x0, y0, z1], [x0, y0, z1, x0, y0, z0],
      [x0, y1, z0, x1, y1, z0], [x1, y1, z0, x1, y1, z1], [x1, y1, z1, x0, y1, z1], [x0, y1, z1, x0, y1, z0],
      [x0, y0, z0, x0, y1, z0], [x1, y0, z0, x1, y1, z0], [x1, y0, z1, x1, y1, z1], [x0, y0, z1, x0, y1, z1],
    ];
    let i = 0;
    for (const e of edges) for (const c of e) v[i++] = c;

    gl.useProgram(this.lineProgram);
    gl.uniformMatrix4fv(this.lineInfo.uProj, false, this.proj);
    gl.uniformMatrix4fv(this.lineInfo.uView, false, this.view);
    gl.uniform4f(this.lineInfo.uColor, 0.06, 0.1, 0.12, 0.55);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, v, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(this.lineInfo.aPos);
    gl.vertexAttribPointer(this.lineInfo.aPos, 3, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.LINES, 0, 24);
    gl.disable(gl.BLEND);
    gl.disableVertexAttribArray(this.lineInfo.aPos);
  }

  drawParticles(particles, glowPass) {
    const list = particles.filter((p) => Boolean(p.glow) === glowPass);
    if (list.length === 0) return;
    const gl = this.gl;
    const needed = list.length * 6 * 9;
    if (this.particleData.length < needed) {
      this.particleData = new Float32Array(needed * 2);
    }
    const data = this.particleData;
    const right = { x: this.view[0], y: this.view[4], z: this.view[8] };
    const up = { x: this.view[1], y: this.view[5], z: this.view[9] };
    let i = 0;
    for (const p of list) {
      const fade = Math.min(1, p.life / Math.max(0.001, p.maxLife * 0.6));
      const s = p.size;
      const u0 = p.uv.u0;
      const u1 = p.uv.u1;
      const v0 = p.uv.v0;
      const v1 = p.uv.v1;
      const corners = [
        [-1, -1, u0, v1],
        [1, -1, u1, v1],
        [1, 1, u1, v0],
        [-1, 1, u0, v0],
      ];
      for (const idx of [0, 1, 2, 0, 2, 3]) {
        const c = corners[idx];
        data[i++] = p.x + right.x * c[0] * s + up.x * c[1] * s;
        data[i++] = p.y + right.y * c[0] * s + up.y * c[1] * s;
        data[i++] = p.z + right.z * c[0] * s + up.z * c[1] * s;
        data[i++] = c[2];
        data[i++] = c[3];
        data[i++] = p.color[0];
        data[i++] = p.color[1];
        data[i++] = p.color[2];
        data[i++] = fade;
      }
    }
    gl.useProgram(this.particleProgram);
    gl.uniformMatrix4fv(this.particleInfo.uProj, false, this.proj);
    gl.uniformMatrix4fv(this.particleInfo.uView, false, this.view);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.atlas);
    gl.uniform1i(this.particleInfo.uAtlas, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.particleBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, i), gl.DYNAMIC_DRAW);
    const stride = 9 * 4;
    gl.enableVertexAttribArray(this.particleInfo.aPos);
    gl.vertexAttribPointer(this.particleInfo.aPos, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(this.particleInfo.aUV);
    gl.vertexAttribPointer(this.particleInfo.aUV, 2, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(this.particleInfo.aColor);
    gl.vertexAttribPointer(this.particleInfo.aColor, 4, gl.FLOAT, false, stride, 20);
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    if (glowPass) gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    else gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, i / 9);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disableVertexAttribArray(this.particleInfo.aPos);
    gl.disableVertexAttribArray(this.particleInfo.aUV);
    gl.disableVertexAttribArray(this.particleInfo.aColor);
  }

  render(world, camera, target, particles) {
    const gl = this.gl;
    this.resize();
    this.refreshChunks(world, 12);

    gl.clearColor(COLORS.fog[0], COLORS.fog[1], COLORS.fog[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.drawSky(camera, camera.yaw, camera.pitch);

    const fovy = (70 * Math.PI) / 180;
    perspective(this.proj, fovy, this.aspect, 0.08, 420);
    const cp = Math.cos(camera.pitch);
    lookAt(this.view, camera, {
      x: camera.x - Math.sin(camera.yaw) * cp,
      y: camera.y + Math.sin(camera.pitch),
      z: camera.z - Math.cos(camera.yaw) * cp,
    });

    gl.useProgram(this.chunkProgram);
    gl.uniformMatrix4fv(this.chunkInfo.uProj, false, this.proj);
    gl.uniformMatrix4fv(this.chunkInfo.uView, false, this.view);
    gl.uniform3fv(this.chunkInfo.uFog, COLORS.fog);
    gl.uniform2f(this.chunkInfo.uFogRange, 36, 132);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.atlas);
    gl.uniform1i(this.chunkInfo.uAtlas, 0);

    for (const entry of this.chunks.values()) {
      if (entry.count === 0) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, entry.buffer);
      const stride = 6 * 4;
      gl.enableVertexAttribArray(this.chunkInfo.aPos);
      gl.vertexAttribPointer(this.chunkInfo.aPos, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(this.chunkInfo.aUV);
      gl.vertexAttribPointer(this.chunkInfo.aUV, 2, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(this.chunkInfo.aShade);
      gl.vertexAttribPointer(this.chunkInfo.aShade, 1, gl.FLOAT, false, stride, 20);
      gl.drawArrays(gl.TRIANGLES, 0, entry.count);
    }

    if (this.isleCount > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.isleBuffer);
      const stride = 6 * 4;
      gl.enableVertexAttribArray(this.chunkInfo.aPos);
      gl.vertexAttribPointer(this.chunkInfo.aPos, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(this.chunkInfo.aUV);
      gl.vertexAttribPointer(this.chunkInfo.aUV, 2, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(this.chunkInfo.aShade);
      gl.vertexAttribPointer(this.chunkInfo.aShade, 1, gl.FLOAT, false, stride, 20);
      gl.drawArrays(gl.TRIANGLES, 0, this.isleCount);
    }

    this.drawHighlight(target);

    for (const p of particles) {
      p.uv = tileUVRect(p.tile);
    }
    this.drawParticles(particles, false);
    this.drawParticles(particles, true);
  }

  dispose() {
    const gl = this.gl;
    for (const entry of this.chunks.values()) gl.deleteBuffer(entry.buffer);
    this.chunks.clear();
  }
}
