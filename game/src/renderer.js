import { LIGHTING } from './config.js';
import {
  lerp,
  lerpColor,
  mat4LookAt,
  mat4Multiply,
  mat4Perspective,
  vec3Normalize,
} from './math3d.js';

function mat4Ortho(left, right, bottom, top, near, far) {
  const lr = 1 / (left - right);
  const bt = 1 / (bottom - top);
  const nf = 1 / (near - far);
  return new Float32Array([
    -2 * lr, 0, 0, 0,
    0, -2 * bt, 0, 0,
    0, 0, 2 * nf, 0,
    (left + right) * lr, (top + bottom) * bt, (far + near) * nf, 1,
  ]);
}

const SHADOW_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform mat4 uLightVP;
uniform mat4 uModel;
void main() {
  gl_Position = uLightVP * uModel * vec4(aPos, 1.0);
}
`;

const SHADOW_FS = `#version 300 es
precision highp float;
void main() {}
`;

const WORLD_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec3 aCol;

uniform mat4 uProj;
uniform mat4 uView;
uniform mat4 uModel;
uniform mat4 uLightVP;
uniform float uTime;
uniform float uIsWater;

out vec3 vNorm;
out vec3 vCol;
out vec3 vWorldPos;
out vec4 vShadowCoord;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  if (uIsWater > 0.5) {
    wp.y += sin(wp.x * 0.14 + uTime * 1.9) * 0.16 + cos(wp.z * 0.12 + uTime * 1.4) * 0.14;
  }
  vWorldPos = wp.xyz;
  vNorm = normalize(mat3(uModel) * aNorm);
  vCol = aCol;
  vShadowCoord = uLightVP * wp;
  gl_Position = uProj * uView * wp;
}
`;

const WORLD_FS = `#version 300 es
precision highp float;
in vec3 vNorm;
in vec3 vCol;
in vec3 vWorldPos;
in vec4 vShadowCoord;

uniform sampler2D uShadowMap;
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
uniform float uTime;
uniform vec3 uWaterDeep;
uniform vec3 uWaterShallow;

out vec4 fragColor;

float computeShadow(vec4 sc, vec3 N, vec3 L) {
  vec3 p = sc.xyz / sc.w * 0.5 + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
  float bias = max(0.0045 * (1.0 - dot(N, L)), 0.0018);
  vec2 texel = vec2(1.0 / 2048.0);
  float lit = 0.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      float d = texture(uShadowMap, p.xy + vec2(float(x), float(y)) * texel).r;
      lit += (p.z - bias <= d) ? 1.0 : 0.0;
    }
  }
  return mix(0.46, 1.0, lit / 9.0);
}

void main() {
  vec3 N = normalize(vNorm);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  vec3 base = vCol;
  float shadow = 1.0;

  if (uIsWater > 0.5) {
    float shore = clamp(vCol.r, 0.0, 1.0);
    base = mix(uWaterDeep, uWaterShallow, smoothstep(0.0, 0.85, shore));

    // Perturbed water ripple normal for sparkling sun glints
    float wx = vWorldPos.x;
    float wz = vWorldPos.z;
    vec3 rN = normalize(vec3(
      sin(wx * 0.35 + uTime * 2.1) * 0.09 + cos(wz * 0.28 - uTime * 1.6) * 0.07,
      1.0,
      cos(wz * 0.33 + uTime * 1.8) * 0.09 + sin(wx * 0.26 + uTime * 1.4) * 0.06
    ));
    N = rN;

    // Animated white coastal foam rings near shore & shoals
    float foamWave = sin(shore * 24.0 - uTime * 2.8 + sin(wx * 0.2 + wz * 0.2) * 1.5);
    float foam = smoothstep(0.62, 0.86, shore) * smoothstep(0.22, 0.65, foamWave);
    float edgeFoam = smoothstep(0.84, 0.96, shore);
    float f = clamp(max(foam * 0.68, edgeFoam * 0.88), 0.0, 1.0);
    base = mix(base, vec3(0.95, 0.99, 1.0), f);

    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), 54.0) * 0.85;
    base += uSunCol * spec;
  } else if (uEmissive < 0.05) {
    shadow = computeShadow(vShadowCoord, N, L);
  }

  float diff = max(dot(N, L), 0.0);
  float hemi = N.y * 0.5 + 0.5;
  float ao = 0.82 + 0.18 * hemi;
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.14 * (0.4 + 0.6 * hemi);

  vec3 litColor = base * (uAmbient * (0.68 + 0.42 * hemi) + uSunCol * diff * 0.96 * shadow) * ao;
  litColor += uSunCol * rim * (uIsWater > 0.5 ? 0.3 : 1.0);

  if (uLightStrength > 0.01) {
    float d = length(vWorldPos - uLightPos);
    float att = 1.0 / (1.0 + 0.0014 * d * d);
    litColor += base * vec3(1.0, 0.82, 0.38) * att * uLightStrength * 2.2;
  }

  litColor += base * uEmissive;

  // Saturation boost for vivid miniature toy diorama look
  float luma = dot(litColor, vec3(0.299, 0.587, 0.114));
  litColor = mix(vec3(luma), litColor, 1.18);

  // Warm soft distance haze
  float camDist = length(uCamPos - vWorldPos);
  float fog = 1.0 - exp(-pow(camDist * uFogDensity, 1.45));
  litColor = mix(litColor, uFogCol, clamp(fog, 0.0, 0.88));

  fragColor = vec4(clamp(litColor, 0.0, 1.0), uAlpha);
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
uniform vec3 uSkyMid;
uniform vec3 uSkyHorizon;
uniform vec3 uSunCol;
out vec4 fragColor;
void main() {
  float h = clamp((vUv.y - 0.36) / 0.64, 0.0, 1.0);
  vec3 col = h < 0.42
    ? mix(uSkyHorizon, uSkyMid, smoothstep(0.0, 0.42, h))
    : mix(uSkyMid, uSkyTop, smoothstep(0.42, 1.0, h));
  float sd = length((vUv - vec2(0.74, 0.72)) * vec2(1.4, 1.0));
  float halo = smoothstep(0.48, 0.0, sd) * 0.34;
  float disc = smoothstep(0.065, 0.032, sd) * 0.85;
  col += uSunCol * (halo + disc);
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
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

    this.shadowSize = 2048;
    this.shadowProg = createProgram(gl, SHADOW_VS, SHADOW_FS);
    this.shadowU = {
      lightVP: gl.getUniformLocation(this.shadowProg, 'uLightVP'),
      model: gl.getUniformLocation(this.shadowProg, 'uModel'),
    };
    this.shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, this.shadowSize, this.shadowSize, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.shadowFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    this.lightVP = mat4Ortho(-108, 108, -108, 108, 10, 290);

    this.worldProg = createProgram(gl, WORLD_VS, WORLD_FS);
    this.skyProg = createProgram(gl, SKY_VS, SKY_FS);

    this.u = {};
    for (const name of [
      'uProj', 'uView', 'uModel', 'uLightVP', 'uShadowMap', 'uTime', 'uIsWater',
      'uSunDir', 'uSunCol', 'uAmbient', 'uFogCol', 'uFogDensity', 'uCamPos',
      'uLightPos', 'uLightStrength', 'uEmissive', 'uAlpha', 'uWaterDeep', 'uWaterShallow',
    ]) {
      this.u[name] = gl.getUniformLocation(this.worldProg, name);
    }

    this.skyU = {
      top: gl.getUniformLocation(this.skyProg, 'uSkyTop'),
      mid: gl.getUniformLocation(this.skyProg, 'uSkyMid'),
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

  getEnv(twilightMix) {
    const day = LIGHTING.day;
    const twi = LIGHTING.twilight;
    return {
      skyTop: lerpColor(day.skyTop, twi.skyTop, twilightMix),
      skyMid: lerpColor(day.skyMid, twi.skyMid, twilightMix),
      skyHorizon: lerpColor(day.skyHorizon, twi.skyHorizon, twilightMix),
      sunColor: lerpColor(day.sunColor, twi.sunColor, twilightMix),
      sunDir: vec3Normalize(lerpColor(day.sunDir, twi.sunDir, twilightMix)),
      ambient: lerpColor(day.ambient, twi.ambient, twilightMix),
      fogColor: lerpColor(day.fogColor, twi.fogColor, twilightMix),
      fogDensity: lerp(day.fogDensity, twi.fogDensity, twilightMix),
      waterDeep: lerpColor(day.waterDeep, twi.waterDeep, twilightMix),
      waterShallow: lerpColor(day.waterShallow, twi.waterShallow, twilightMix),
    };
  }

  beginShadowPass(twilightMix) {
    const gl = this.gl;
    const env = this.getEnv(twilightMix);
    const eye = [env.sunDir[0] * 145, env.sunDir[1] * 145 + 10, env.sunDir[2] * 145];
    const lightView = mat4LookAt(eye, [0, 6, 8], [0, 1, 0]);
    const lightProj = mat4Ortho(-108, 108, -108, 108, 15, 310);
    this.lightVP = mat4Multiply(lightProj, lightView);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, this.shadowSize, this.shadowSize);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.useProgram(this.shadowProg);
    gl.uniformMatrix4fv(this.shadowU.lightVP, false, this.lightVP);
  }

  drawShadow(gpuMesh, modelMatrix) {
    const gl = this.gl;
    gl.uniformMatrix4fv(this.shadowU.model, false, modelMatrix);
    gl.bindVertexArray(gpuMesh.vao);
    gl.drawArrays(gl.TRIANGLES, 0, gpuMesh.count);
    gl.bindVertexArray(null);
  }

  beginFrame(viewMatrix, camPos, time, twilightMix, lighthouseTop) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.resize();
    const env = this.getEnv(twilightMix);

    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // 3-stop golden-hour sky dome pass
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.skyProg);
    gl.uniform3fv(this.skyU.top, env.skyTop);
    gl.uniform3fv(this.skyU.mid, env.skyMid);
    gl.uniform3fv(this.skyU.horizon, env.skyHorizon);
    gl.uniform3fv(this.skyU.sun, env.sunColor);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);

    // World shader pass with soft PCF shadows
    const aspect = this.canvas.width / Math.max(1, this.canvas.height);
    const proj = mat4Perspective((56 * Math.PI) / 180, aspect, 0.5, 480);

    gl.useProgram(this.worldProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.uniform1i(this.u.uShadowMap, 0);
    gl.uniformMatrix4fv(this.u.uProj, false, proj);
    gl.uniformMatrix4fv(this.u.uView, false, viewMatrix);
    gl.uniformMatrix4fv(this.u.uLightVP, false, this.lightVP);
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
