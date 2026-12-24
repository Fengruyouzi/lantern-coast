import { LIGHTING } from './config.js';
import { lerp, lerpColor, mat4Perspective, vec3Normalize } from './math3d.js';

const WORLD_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec3 aCol;

uniform mat4 uProj;
uniform mat4 uView;
uniform mat4 uModel;
uniform float uTime;
uniform float uIsWater;

out vec3 vNorm;
out vec3 vCol;
out vec3 vWorldPos;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  if (uIsWater > 0.5) {
    wp.y += sin(wp.x * 0.11 + uTime * 1.6) * 0.18 + cos(wp.z * 0.09 + uTime * 1.2) * 0.16;
  }
  vWorldPos = wp.xyz;
  vNorm = normalize(mat3(uModel) * aNorm);
  vCol = aCol;
  gl_Position = uProj * uView * wp;
}
`;

const WORLD_FS = `#version 300 es
precision highp float;
in vec3 vNorm;
in vec3 vCol;
in vec3 vWorldPos;

uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uAmbient;
uniform vec3 uFogCol;
uniform float uFogDensity;
uniform vec3 uCamPos;
uniform vec3 uLightPos;
uniform float uLightStrength;
uniform float uEmissive;
uniform float uAlpha;
uniform float uIsWater;
uniform vec3 uWaterDeep;
uniform vec3 uWaterShallow;

out vec4 fragColor;

void main() {
  vec3 N = normalize(vNorm);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);

  float diff = max(dot(N, L), 0.0);
  float hemi = N.y * 0.5 + 0.5;
  vec3 base = vCol;

  if (uIsWater > 0.5) {
    float dist = length(vWorldPos.xz);
    float shallow = 1.0 - smoothstep(42.0, 128.0, dist);
    base = mix(uWaterDeep, uWaterShallow, shallow * 0.72);
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), 42.0) * 0.65;
    base += uSunCol * spec;
  }

  vec3 col = base * (uAmbient * (0.72 + 0.42 * hemi) + uSunCol * diff * 0.85);

  if (uLightStrength > 0.01) {
    float d = length(vWorldPos - uLightPos);
    float att = 1.0 / (1.0 + 0.0018 * d * d);
    col += base * vec3(1.0, 0.8, 0.38) * att * uLightStrength * 2.1;
  }

  col += base * uEmissive;

  float camDist = length(uCamPos - vWorldPos);
  float fog = 1.0 - exp(-pow(camDist * uFogDensity, 1.5));
  col = mix(col, uFogCol, clamp(fog, 0.0, 0.92));

  fragColor = vec4(col, uAlpha);
}
`;

const SKY_VS = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.999, 1.0);
}
`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform vec3 uSunCol;
out vec4 fragColor;
void main() {
  float h = clamp((vUv.y - 0.35) / 0.65, 0.0, 1.0);
  vec3 col = mix(uSkyHorizon, uSkyTop, pow(h, 0.72));
  float sunGlow = smoothstep(0.65, 0.98, 1.0 - abs(vUv.x - 0.72) * 1.4) * smoothstep(0.35, 0.72, vUv.y);
  col += uSunCol * sunGlow * 0.14;
  fragColor = vec4(col, 1.0);
}
`;

function compileShader(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(s) || 'Shader compile failed');
  }
  return s;
}

function createProgram(gl, vsSrc, fsSrc) {
  const p = gl.createProgram();
  gl.attachShader(p, compileShader(gl, gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(p, compileShader(gl, gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(p) || 'Program link failed');
  }
  return p;
}

export class WebGLRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL2 is required to run Lantern Coast.');
    this.gl = gl;

    this.worldProg = createProgram(gl, WORLD_VS, WORLD_FS);
    this.skyProg = createProgram(gl, SKY_VS, SKY_FS);

    this.u = {};
    for (const name of [
      'uProj', 'uView', 'uModel', 'uTime', 'uIsWater', 'uSunDir', 'uSunCol',
      'uAmbient', 'uFogCol', 'uFogDensity', 'uCamPos', 'uLightPos',
      'uLightStrength', 'uEmissive', 'uAlpha', 'uWaterDeep', 'uWaterShallow',
    ]) {
      this.u[name] = gl.getUniformLocation(this.worldProg, name);
    }

    this.skyU = {
      top: gl.getUniformLocation(this.skyProg, 'uSkyTop'),
      horizon: gl.getUniformLocation(this.skyProg, 'uSkyHorizon'),
      sun: gl.getUniformLocation(this.skyProg, 'uSunCol'),
    };

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  uploadMesh(meshData) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const pushAttr = (loc, data) => {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
    };
    pushAttr(0, meshData.positions);
    pushAttr(1, meshData.normals);
    pushAttr(2, meshData.colors);

    gl.bindVertexArray(null);
    return { vao, count: meshData.vertexCount };
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.floor(this.canvas.clientWidth * dpr);
    const h = Math.floor(this.canvas.clientHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  beginFrame(viewMatrix, camPos, time, twilightMix, lighthouseTop) {
    this.resize();
    const gl = this.gl;
    const day = LIGHTING.day;
    const twi = LIGHTING.twilight;
    const env = {
      skyTop: lerpColor(day.skyTop, twi.skyTop, twilightMix),
      skyHorizon: lerpColor(day.skyHorizon, twi.skyHorizon, twilightMix),
      sunColor: lerpColor(day.sunColor, twi.sunColor, twilightMix),
      sunDir: vec3Normalize(lerpColor(day.sunDir, twi.sunDir, twilightMix)),
      ambient: lerpColor(day.ambient, twi.ambient, twilightMix),
      fogColor: lerpColor(day.fogColor, twi.fogColor, twilightMix),
      fogDensity: lerp(day.fogDensity, twi.fogDensity, twilightMix),
      waterDeep: lerpColor(day.waterDeep, twi.waterDeep, twilightMix),
      waterShallow: lerpColor(day.waterShallow, twi.waterShallow, twilightMix),
    };

    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Sky pass
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.skyProg);
    gl.uniform3fv(this.skyU.top, env.skyTop);
    gl.uniform3fv(this.skyU.horizon, env.skyHorizon);
    gl.uniform3fv(this.skyU.sun, env.sunColor);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);

    // World shader setup
    const aspect = this.canvas.width / Math.max(1, this.canvas.height);
    const proj = mat4Perspective((56 * Math.PI) / 180, aspect, 0.5, 480);

    gl.useProgram(this.worldProg);
    gl.uniformMatrix4fv(this.u.uProj, false, proj);
    gl.uniformMatrix4fv(this.u.uView, false, viewMatrix);
    gl.uniform1f(this.u.uTime, time);
    gl.uniform3fv(this.u.uSunDir, env.sunDir);
    gl.uniform3fv(this.u.uSunCol, env.sunColor);
    gl.uniform3fv(this.u.uAmbient, env.ambient);
    gl.uniform3fv(this.u.uFogCol, env.fogColor);
    gl.uniform1f(this.u.uFogDensity, env.fogDensity);
    gl.uniform3fv(this.u.uCamPos, camPos);
    gl.uniform3fv(this.u.uLightPos, lighthouseTop);
    gl.uniform1f(this.u.uLightStrength, twilightMix);
    gl.uniform3fv(this.u.uWaterDeep, env.waterDeep);
    gl.uniform3fv(this.u.uWaterShallow, env.waterShallow);
  }

  draw(gpuMesh, modelMatrix, opts = {}) {
    const gl = this.gl;
    if (opts.noCull) gl.disable(gl.CULL_FACE);
    if (opts.depthWrite === false) gl.depthMask(false);
    gl.uniformMatrix4fv(this.u.uModel, false, modelMatrix);
    gl.uniform1f(this.u.uIsWater, opts.isWater ? 1.0 : 0.0);
    gl.uniform1f(this.u.uEmissive, opts.emissive || 0.0);
    gl.uniform1f(this.u.uAlpha, opts.alpha ?? 1.0);
    gl.bindVertexArray(gpuMesh.vao);
    gl.drawArrays(gl.TRIANGLES, 0, gpuMesh.count);
    gl.bindVertexArray(null);
    if (opts.depthWrite === false) gl.depthMask(true);
    if (opts.noCull) gl.enable(gl.CULL_FACE);
  }
}
