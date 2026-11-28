// Iridescent chapter sweep, matching the reference's Glimm timing and palette.
(() => {
  const vertexSource = 'attribute vec2 a; void main(){gl_Position=vec4(a,0.,1.);}';
  const fragmentSource = `
    precision mediump float;
    uniform vec2 resolution;
    uniform float time, progress, alpha, hue;
    void main() {
      vec2 uv = gl_FragCoord.xy / resolution;
      float wave = sin(uv.y*6.+time*1.3)*.020
                 + sin(uv.y*13.-time*.9+1.4)*.012
                 + sin(uv.y*21.+time*1.7+2.6)*.006;
      float d = uv.x - (-.2+progress*1.4) - wave;
      float band = exp(-d*d*6.);
      vec3 normal = normalize(vec3(12.*d*band*.18,0.,1.));
      float trail = pow(clamp(.5-d*1.3,0.,1.),2.5)*.30;
      float intensity = max(band*.95,trail);
      float edge = smoothstep(0.,.015,uv.y)*(1.-smoothstep(.985,1.,uv.y));
      float tone = normal.x*.45 + uv.x*1.4 + uv.y*.35 + hue + time*.04;
      vec3 color = vec3(.46,.88,.33) + vec3(.6,.58,.74)
        * cos(6.2831853*(vec3(.5)*tone + vec3(.54,.22,.84)));
      vec3 light = normalize(normalize(vec3(.35,.55,.9))+vec3(0.,0.,1.));
      float fresnel = pow(1.-clamp(normal.z,0.,1.),3.);
      float specular = pow(clamp(dot(normal,light),0.,1.),80.);
      float fade = .2+.8*4.*progress*(1.-progress);
      float body = intensity*edge*alpha*fade;
      float highlight = band*edge*alpha*fade*.55;
      vec3 emission = (color*fresnel*.55+vec3(specular)*1.1)*highlight;
      gl_FragColor = vec4(color*body+emission,min(body+(fresnel*.4+specular*.9)*highlight,1.));
    }`;
  let renderer;
  function createRenderer() {
    const canvas = document.createElement('canvas');
    canvas.className = 'nav-transition';
    canvas.setAttribute('aria-hidden', 'true');
    const gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true });
    if (!gl) return null;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) { gl.deleteShader(shader); return null; }
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), gl.STATIC_DRAW);
    const attribute = gl.getAttribLocation(program, 'a');
    gl.enableVertexAttribArray(attribute);
    gl.vertexAttribPointer(attribute, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const uniforms = Object.fromEntries(['resolution','time','progress','alpha','hue'].map(name => [name, gl.getUniformLocation(program, name)]));
    gl.uniform1f(uniforms.hue, Math.random()*.4);
    canvas.hidden = true;
    document.body.append(canvas);
    return { canvas, gl, uniforms };
  }
  window.runChapterTransition = midpoint => new Promise(resolve => {
    renderer ??= createRenderer();
    if (!renderer || renderer.gl.isContextLost()) { midpoint(); resolve(); return; }
    const { canvas, gl, uniforms } = renderer;
    const ratio = Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(innerWidth*ratio);
    canvas.height = Math.round(innerHeight*ratio);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(uniforms.resolution, canvas.width, canvas.height);
    canvas.hidden = false;
    const started = performance.now();
    let jumped = false;
    let finished = false;
    let frame;
    function finish() {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(frame);
      clearTimeout(watchdog);
      canvas.hidden = true;
      if (!jumped) { jumped = true; midpoint(); }
      resolve();
    }
    const watchdog = setTimeout(finish, 3000);
    function draw(now) {
      if (finished) return;
      const elapsed = now-started;
      const progress = 1-Math.pow(1-Math.min(elapsed/1500, 1), 4);
      if (progress >= .5 && !jumped) { jumped = true; midpoint(); }
      if (elapsed >= 2100 || matchMedia('(prefers-reduced-motion: reduce)').matches) return finish();
      const outro = Math.max(0,(elapsed-1500)/600);
      const fade = outro < .5 ? 4*outro*outro*outro : 1-Math.pow(-2*outro+2,3)/2;
      gl.clearColor(0,0,0,0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(uniforms.time, now/1000);
      gl.uniform1f(uniforms.progress, progress);
      gl.uniform1f(uniforms.alpha, 1-fade);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
      frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
  });
})();
