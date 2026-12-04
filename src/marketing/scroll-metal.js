(() => {
  'use strict';
  const stage = document.querySelector('[data-metal-stage]');
  const canvas = document.querySelector('[data-metal-canvas]');
  if (!stage || !canvas) return;
  let backdrop = stage.hasAttribute('data-metal-backdrop');
  let label = stage.querySelector('[data-metal-label]');
  let description = stage.querySelector('[data-metal-description]');
  let fallback = stage.querySelector('[data-metal-fallback]');
  let sections = Array.from(document.querySelectorAll('[data-metal-shape]')).filter(el => el !== stage && el !== canvas);
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const names = ['knot', 'ring', 'orbit', 'weave', 'bloom', 'coil'];
  const lightA = new Float32Array(3), lightB = new Float32Array(3);
  const targetLightA = new Float32Array(3), targetLightB = new Float32Array(3);
  const tilt = new Float64Array(3), targetTilt = new Float64Array(3);
  let cropBlend = backdrop ? 1 : 0, targetCropBlend = cropBlend;
  let navigationInProgress = false, navigationElapsed = 0;
  const routeShapeFor = pathname => /\/purpose(?:\.html)?\/?$/i.test(pathname) ? 1
    : /\/projects(?:\.html)?\/?$/i.test(pathname) ? 2
      : /\/(?:get-)?involved(?:\.html)?\/?$/i.test(pathname) ? 4 : 0;
  let routeShape = routeShapeFor(location.pathname);
  // The footer changes the palette while retaining the authored closing form.
  const shapeSection = section => section?.dataset.metalShape === 'closing' ? document.querySelector('main .story-closing') : section;
  const authoredShape = section => backdrop ? routeShape : Math.max(0, names.indexOf(shapeSection(section)?.dataset.metalShape));
  const weights = new Float64Array(names.length);
  weights[0] = 1;
  const pointer = new Float64Array(2), pointerTarget = new Float64Array(2);
  let enabled = typeof window.evfMotionEnabled === 'boolean' ? window.evfMotionEnabled : !preference.matches;
  let reducedStatic = preference.matches && !enabled;
  let localRequest = false, lost = false, visible = true, frame = 0, previousTime = 0, time = 0;
  let measureDirty = true, resizeDirty = true, drawDirty = true, active = null, targetShape = 0, renderedShape = 0;
  let renderer = null, lastDraw = -Infinity;
  stage.dataset.metalReady = 'false';
  const snapAppearance = () => {
    lightA.set(targetLightA); lightB.set(targetLightB); tilt.set(targetTilt);
    cropBlend = targetCropBlend;
    stage.style.setProperty('--metal-background-progress', String(cropBlend));
  };
  const readAppearance = (snap = false) => {
    const appearance = getComputedStyle(stage);
    const readLight = (property, destination, fallbackHex) => {
      const value = appearance.getPropertyValue(property).trim().replace(/^#/, '');
      const hex = /^[\da-f]{6}$/i.test(value) ? value : fallbackHex;
      for (let channel = 0; channel < 3; channel++) destination[channel] = parseInt(hex.slice(channel * 2, channel * 2 + 2), 16) / 255;
    };
    readLight('--metal-light-a', targetLightA, 'e32ba6');
    readLight('--metal-light-b', targetLightB, '29b89e');
    ['x', 'y', 'z'].forEach((axis, i) => {
      const value = parseFloat(appearance.getPropertyValue(`--metal-tilt-${axis}`));
      targetTilt[i] = Number.isFinite(value) ? value : [0.75, -0.18, -0.4][i];
    });
    targetCropBlend = backdrop ? 1 : 0;
    if (snap) snapAppearance();
  };
  readAppearance(true);

  const updateControl = () => {
    stage.dataset.metalPaused = String(!enabled || lost);
    document.querySelectorAll('[data-metal-motion]').forEach(button => {
      button.textContent = lost ? 'Animation unavailable' : enabled ? (backdrop ? 'Pause background' : 'Pause animation') : (backdrop ? 'Play background' : 'Play animation');
      button.disabled = lost;
      button.removeAttribute('aria-pressed');
      if (lost) button.title = 'An illustrated sculpture is shown because animated 3D is unavailable.';
    });
    canvas.setAttribute('role', backdrop ? 'presentation' : 'img');
    if (backdrop) { canvas.setAttribute('aria-hidden', 'true'); canvas.removeAttribute('aria-label'); }
    else { canvas.removeAttribute('aria-hidden'); canvas.setAttribute('aria-label', `A ${enabled && !lost ? 'moving' : 'still'} liquid-metal ${names[renderedShape]} sculpture.`); }
  };
  const request = () => { if (!frame && !document.hidden) frame = requestAnimationFrame(tick); };
  const setRenderedTarget = (shape, snap = false) => {
    targetShape = shape;
    renderedShape = shape;
    canvas.dataset.shape = names[shape];
    if (snap) { weights.fill(0); weights[shape] = 1; }
    drawDirty = true;
    updateControl();
  };
  const activate = section => {
    if (!section || section === active) return;
    const firstSection = active === null;
    active = section;
    const shape = authoredShape(section);
    const theme = section.dataset.metalTheme === 'dark' ? 'dark' : 'light';
    stage.dataset.metalActiveShape = names[shape];
    stage.dataset.metalTheme = theme;
    document.body.dataset.metalTheme = theme;
    const caption = shapeSection(section);
    if (label) label.textContent = caption?.dataset.metalLabel || names[shape];
    if (description) description.textContent = caption?.dataset.metalDescription || '';
    if (enabled || reducedStatic || firstSection && !navigationInProgress) setRenderedTarget(shape, reducedStatic || firstSection && !navigationInProgress);
  };
  const measure = () => {
    measureDirty = false;
    const rect = stage.getBoundingClientRect(), style = getComputedStyle(stage);
    visible = rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight
      && rect.right > 0 && rect.left < innerWidth && style.display !== 'none' && style.visibility !== 'hidden'
      && Number(style.opacity) > 0.001 && stage.dataset.metalHidden !== 'true' && !stage.inert;
    let readingLine = innerHeight * 0.45;
    if (!backdrop && innerWidth <= 760 && rect.width > innerWidth * 0.8) readingLine = Math.max(readingLine, rect.bottom + (innerHeight - rect.bottom) * 0.3);
    let selected = null, nearest = Infinity;
    const atPageEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
    for (const section of sections) {
      const bounds = section.getBoundingClientRect();
      if (atPageEnd && section.dataset.metalShape === 'closing' && bounds.top < innerHeight && bounds.bottom > 0) {
        selected = section;
        break;
      }
      const distance = bounds.top > readingLine ? bounds.top - readingLine : bounds.bottom < readingLine ? readingLine - bounds.bottom : 0;
      if (distance < nearest) { nearest = distance; selected = section; }
    }
    activate(selected);
  };
  const changeMotion = next => {
    enabled = !!next;
    if (enabled) reducedStatic = false;
    else if (!localRequest && preference.matches) reducedStatic = true;
    if (active && (enabled || reducedStatic)) setRenderedTarget(authoredShape(active), reducedStatic);
    if (!enabled && (navigationInProgress || reducedStatic)) {
      setRenderedTarget(authoredShape(active), true);
      snapAppearance();
      navigationInProgress = false;
    }
    previousTime = 0;
    updateControl();
    request();
  };
  const showFallback = () => {
    lost = true;
    setRenderedTarget(authoredShape(active), true);
    snapAppearance();
    navigationInProgress = false;
    stage.dataset.metalReady = 'false';
    canvas.hidden = true;
    if (fallback) fallback.hidden = false;
    updateControl();
  };
  function tick(stamp) {
    frame = 0;
    if (document.hidden) { previousTime = 0; return; }
    if (measureDirty) measure();
    const animate = enabled && visible && !lost;
    // Resize and redraw together so a 30fps backdrop never clears its canvas
    // on an intermediate WAAPI layout frame without painting the new size.
    const paintAllowed = !backdrop || !animate || stamp - lastDraw >= 1000 / 30;
    if (resizeDirty && renderer && !lost && paintAllowed) { renderer.resize(); resizeDirty = false; drawDirty = true; }
    if (animate) {
      const dt = previousTime ? Math.min((stamp - previousTime) / 1000, 0.04) : 0;
      previousTime = stamp;
      time += dt * (1 - cropBlend * 0.76);
      const ease = 1 - Math.exp(-dt * 3.5);
      for (let i = 0; i < weights.length; i++) weights[i] += ((i === targetShape ? 1 : 0) - weights[i]) * ease;
      for (let i = 0; i < 3; i++) {
        lightA[i] += (targetLightA[i] - lightA[i]) * ease;
        lightB[i] += (targetLightB[i] - lightB[i]) * ease;
        tilt[i] += (targetTilt[i] - tilt[i]) * ease;
      }
      cropBlend += (targetCropBlend - cropBlend) * ease;
      if (navigationInProgress) { navigationElapsed += dt; if (navigationElapsed >= 1.2) navigationInProgress = false; }
      pointer[0] += (pointerTarget[0] - pointer[0]) * ease;
      pointer[1] += (pointerTarget[1] - pointer[1]) * ease;
      drawDirty = true;
    } else previousTime = 0;
    if (drawDirty && renderer && visible && !lost && paintAllowed) { renderer.draw(); drawDirty = false; lastDraw = stamp; }
    if (animate) request();
  }
  addEventListener('scroll', () => { measureDirty = true; request(); }, { passive: true });
  addEventListener('resize', () => { resizeDirty = true; measureDirty = true; request(); }, { passive: true });
  document.addEventListener('visibilitychange', () => {
    previousTime = 0;
    if (document.hidden) { if (frame) cancelAnimationFrame(frame); frame = 0; }
    else { measureDirty = true; request(); }
  });
  addEventListener('evf-motion-change', event => changeMotion(event.detail.enabled));
  addEventListener('evf-page-change', event => {
    backdrop = stage.hasAttribute('data-metal-backdrop');
    routeShape = routeShapeFor(event.detail?.pathname || location.pathname);
    sections = Array.from(document.querySelectorAll('[data-metal-shape]')).filter(el => el !== stage && el !== canvas);
    label = stage.querySelector('[data-metal-label]');
    description = stage.querySelector('[data-metal-description]');
    fallback = stage.querySelector('[data-metal-fallback]');
    active = null;
    navigationInProgress = true;
    navigationElapsed = 0;
    readAppearance();
    measureDirty = true;
    measure();
    if (backdrop) {
      stage.dataset.metalActiveShape = names[routeShape];
      setRenderedTarget(routeShape, !enabled || reducedStatic || lost);
    } else if (!enabled || reducedStatic || lost) setRenderedTarget(authoredShape(active), true);
    if (!enabled || reducedStatic || lost) { snapAppearance(); navigationInProgress = false; }
    resizeDirty = true;
    drawDirty = true;
    lastDraw = -Infinity;
    updateControl();
    request();
  });
  document.addEventListener('click', event => {
    if (!event.target.closest?.('[data-metal-motion]')) return;
    if (lost) return;
    localRequest = true;
    reducedStatic = false;
    if (typeof window.evfSetMotion === 'function') window.evfSetMotion(!enabled);
    else changeMotion(!enabled);
    localRequest = false;
  });
  preference.addEventListener('change', event => {
    if (event.matches) { reducedStatic = true; changeMotion(false); }
    else { reducedStatic = false; changeMotion(typeof window.evfMotionEnabled === 'boolean' ? window.evfMotionEnabled : true); }
  });
  stage.addEventListener('pointermove', event => {
    if (!enabled || lost || event.pointerType === 'touch') return;
    const rect = canvas.getBoundingClientRect();
    pointerTarget[0] = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width - 0.5) * 2));
    pointerTarget[1] = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height - 0.5) * 2));
  }, { passive: true });
  stage.addEventListener('pointerleave', () => { pointerTarget.fill(0); }, { passive: true });
  if ('ResizeObserver' in window) new ResizeObserver(() => { resizeDirty = true; measureDirty = true; request(); }).observe(canvas);
  if ('IntersectionObserver' in window) new IntersectionObserver(() => { measureDirty = true; request(); }).observe(stage);
  if ('MutationObserver' in window) new MutationObserver(() => { measureDirty = true; request(); }).observe(stage, { attributes: true, attributeFilter: ['inert', 'data-metal-hidden'] });
  updateControl();
  if (backdrop) { stage.dataset.metalActiveShape = names[routeShape]; setRenderedTarget(routeShape, true); }
  measure();
  // A manually paused initial page still receives its first authored form.
  if (!enabled && !reducedStatic && active) setRenderedTarget(authoredShape(active), true);

  try {
    const gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: false, powerPreference: 'low-power' });
    if (!gl) throw new Error('WebGL unavailable');
    const vertexSource = `
      attribute vec3 aPosition;
      attribute vec3 aNormal;
      uniform mat4 uModel;
      uniform mat4 uMVP;
      varying vec3 vPosition;
      varying vec3 vNormal;
      void main() {
        vec4 world = uModel * vec4(aPosition, 1.0);
        vPosition = world.xyz;
        vNormal = normalize(mat3(uModel) * aNormal);
        gl_Position = uMVP * vec4(aPosition, 1.0);
      }
    `;
    const fragmentSource = `
      precision mediump float;
      varying vec3 vPosition;
      varying vec3 vNormal;
      uniform vec2 uPointer;
      uniform float uCameraDistance;
      uniform vec3 uLightA;
      uniform vec3 uLightB;
      vec3 studio(vec3 r) {
        float h = r.y;
        vec3 silver = vec3(0.54, 0.59, 0.57);
        silver = mix(silver, vec3(0.94, 0.97, 0.95), smoothstep(-0.38, -0.08, h));
        float darkBand = smoothstep(-0.03, 0.055, h) * (1.0 - smoothstep(0.23, 0.29, h));
        silver = mix(silver, vec3(0.027, 0.038, 0.043), darkBand * 0.96);
        float upperBand = smoothstep(0.57, 0.60, h) * (1.0 - smoothstep(0.74, 0.84, h));
        silver = mix(silver, vec3(0.19, 0.22, 0.25), upperBand * 0.82);
        float whitePanel = pow(max(dot(r, normalize(vec3(-0.6 + uPointer.x * 0.22, 0.55, 1.1))), 0.0), 20.0);
        silver += vec3(0.58, 0.58, 0.54) * whitePanel;
        float accentPanelA = pow(max(dot(r, normalize(vec3(-1.1, -0.22 + uPointer.y * 0.13, 0.4))), 0.0), 13.0);
        float accentPanelB = pow(max(dot(r, normalize(vec3(1.0, -0.3, 0.8))), 0.0), 16.0);
        silver = mix(silver, uLightA, accentPanelA * 0.70);
        silver = mix(silver, uLightB, accentPanelB * 0.68);
        float strip = pow(max(dot(r, normalize(vec3(0.5, 0.05, -1.0))), 0.0), 70.0);
        return silver + vec3(0.55) * strip;
      }
      void main() {
        vec3 n = normalize(vNormal);
        vec3 view = normalize(vec3(0.0, 0.0, uCameraDistance) - vPosition);
        vec3 reflection = reflect(-view, n);
        vec3 color = studio(reflection);
        float fresnel = pow(1.0 - max(dot(n, view), 0.0), 4.0);
        color *= 0.80 + 0.20 * max(dot(n, normalize(vec3(-0.5, 1.0, 1.1))), 0.0);
        color += vec3(0.12, 0.15, 0.13) * fresnel;
        float specular = pow(max(dot(reflect(normalize(vec3(0.5, -1.0, -1.0)), n), view), 0.0), 96.0);
        color += vec3(0.9) * specular;
        color = clamp(color, 0.0, 1.0);
        gl_FragColor = vec4(pow(color, vec3(0.86)), 1.0);
      }
    `;
    const compile = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) { gl.deleteShader(shader); throw new Error('Shader unavailable'); }
      return shader;
    };
    const program = gl.createProgram();
    const vs = compile(gl.VERTEX_SHADER, vertexSource), fs = compile(gl.FRAGMENT_SHADER, fragmentSource);
    gl.attachShader(program, vs); gl.attachShader(program, fs); gl.linkProgram(program); gl.deleteShader(vs); gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Renderer unavailable');
    gl.useProgram(program); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clearColor(0,0,0,0);
    const segments = 192, sides = 24, vertexCount = (segments + 1) * (sides + 1), sampleCount = (segments + 1) * 3;
    const positions = new Float32Array(vertexCount * 3), normals = new Float32Array(vertexCount * 3);
    const indices = new Uint16Array(segments * sides * 6);
    const radialCos = new Float64Array(sides + 1), radialSin = new Float64Array(sides + 1);
    const parameters = new Float64Array(sampleCount), forms = new Float64Array(names.length * sampleCount * 3), deformations = new Float64Array(names.length * sampleCount * 3);
    let cursor = 0;
    for (let i=0;i<segments;i++) for(let j=0;j<sides;j++) { const a=i*(sides+1)+j,b=a+sides+1; indices.set([a,a+1,b,a+1,b+1,b],cursor);cursor+=6; }
    for(let j=0;j<=sides;j++){const a=j/sides*Math.PI*2;radialCos[j]=Math.cos(a);radialSin[j]=Math.sin(a);}
    for(let i=0;i<=segments;i++) for(let sample=0;sample<3;sample++) {
      const s=i*3+sample,t=i/segments*Math.PI*2+(sample-1)*0.002;
      parameters[s]=t;
      const c=Math.cos(t),sn=Math.sin(t),c2=Math.cos(t*2),s2=Math.sin(t*2),c3=Math.cos(t*3),s3=Math.sin(t*3);
      const petal=1.4+0.45*Math.cos(t*5);
      const points=[[(1.48+0.55*c3)*c2,(1.48+0.55*c3)*s2,0.82*s3],[1.65*c,1.65*sn,0.10*s2],[1.92*c,1.02*sn,0.82*s2],[1.75*c,1.25*s2,0.75*s3],[petal*c,petal*sn,0.30*Math.sin(t*5)],[(1.3+0.5*c)*c3,(1.3+0.5*c)*s3,0.9*sn]];
      const drift=[[c2,s2,0],[c*0.45,sn*0.45,0],[c*0.5,sn*0.5,0],[c*0.35,s2*0.35,s3*0.2],[c*0.5,sn*0.5,0],[c3*0.3,s3*0.3,sn*0.2]];
      for(let shape=0;shape<names.length;shape++){const at=(shape*sampleCount+s)*3;forms.set(points[shape],at);deformations.set(drift[shape],at);}
    }
    const positionBuffer=gl.createBuffer(),normalBuffer=gl.createBuffer(),indexBuffer=gl.createBuffer();
    const bind=(buffer,name,data)=>{gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);const at=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(at);gl.vertexAttribPointer(at,3,gl.FLOAT,false,0,0);};
    bind(positionBuffer,'aPosition',positions);bind(normalBuffer,'aNormal',normals);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indexBuffer);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
    const modelLocation=gl.getUniformLocation(program,'uModel'),mvpLocation=gl.getUniformLocation(program,'uMVP'),pointerLocation=gl.getUniformLocation(program,'uPointer'),cameraLocation=gl.getUniformLocation(program,'uCameraDistance'),lightALocation=gl.getUniformLocation(program,'uLightA'),lightBLocation=gl.getUniformLocation(program,'uLightB');
    const point=new Float64Array(3),before=new Float64Array(3),after=new Float64Array(3);
    const center=(sample,out)=>{
      out.fill(0);
      const drift=Math.sin(parameters[sample]*5+time*0.43)*0.048;
      for(let shape=0;shape<names.length;shape++){const w=weights[shape];if(w<1e-8)continue;const at=(shape*sampleCount+sample)*3;out[0]+=w*(forms[at]+drift*deformations[at]);out[1]+=w*(forms[at+1]+drift*deformations[at+1]);out[2]+=w*(forms[at+2]+drift*deformations[at+2]);}
    };
    const updateGeometry=()=>{
      let offset=0;
      for(let i=0;i<=segments;i++){
        center(i*3,before);center(i*3+1,point);center(i*3+2,after);
        let tx=after[0]-before[0],ty=after[1]-before[1],tz=after[2]-before[2];
        let length=Math.hypot(tx,ty,tz)||1;tx/=length;ty/=length;tz/=length;
        const rx=point[0],ry=point[1],rz=point[2]*0.45,along=rx*tx+ry*ty+rz*tz;
        let nx=rx-tx*along,ny=ry-ty*along,nz=rz-tz*along;
        length=Math.hypot(nx,ny,nz);
        if(length<1e-7){if(Math.abs(ty)<0.9){nx=-tz;ny=0;nz=tx;}else{nx=0;ny=tz;nz=-ty;}length=Math.hypot(nx,ny,nz)||1;}
        nx/=length;ny/=length;nz/=length;
        let bx=ty*nz-tz*ny,by=tz*nx-tx*nz,bz=tx*ny-ty*nx;
        length=Math.hypot(bx,by,bz)||1;bx/=length;by/=length;bz/=length;
        const thickness=0.29+Math.sin(parameters[i*3+1]*3+time*0.38)*0.018;
        for(let j=0;j<=sides;j++){const co=radialCos[j],si=radialSin[j],x=nx*co+bx*si,y=ny*co+by*si,z=nz*co+bz*si;normals[offset]=x;positions[offset]=point[0]+x*thickness;offset++;normals[offset]=y;positions[offset]=point[1]+y*thickness;offset++;normals[offset]=z;positions[offset]=point[2]+z*thickness;offset++;}
      }
      gl.bindBuffer(gl.ARRAY_BUFFER,positionBuffer);gl.bufferSubData(gl.ARRAY_BUFFER,0,positions);gl.bindBuffer(gl.ARRAY_BUFFER,normalBuffer);gl.bufferSubData(gl.ARRAY_BUFFER,0,normals);
    };
    const rx=new Float32Array(16),ry=new Float32Array(16),rz=new Float32Array(16),model=new Float32Array(16),temp1=new Float32Array(16),temp2=new Float32Array(16),mvp=new Float32Array(16),projection=new Float32Array(16),view=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,-9,1]);
    const multiply=(out,a,b)=>{out.fill(0);for(let column=0;column<4;column++)for(let row=0;row<4;row++)for(let k=0;k<4;k++)out[column*4+row]+=a[k*4+row]*b[column*4+k];};
    const rotation=(out,axis,angle)=>{out.fill(0);out[15]=1;const c=Math.cos(angle),s=Math.sin(angle);if(axis===0){out[0]=1;out[5]=c;out[6]=s;out[9]=-s;out[10]=c;}else if(axis===1){out[0]=c;out[2]=-s;out[5]=1;out[8]=s;out[10]=c;}else{out[0]=c;out[1]=s;out[4]=-s;out[5]=c;out[10]=1;}};
    let cameraDistance=9,aspectRatio=1;
    renderer={
      resize(){
        const rect=canvas.getBoundingClientRect(),dpr=backdrop?Math.min(devicePixelRatio||1,1,1400/Math.max(rect.width,rect.height,1)):Math.min(devicePixelRatio||1,1.5),width=Math.max(1,Math.round(rect.width*dpr)),height=Math.max(1,Math.round(rect.height*dpr));
        if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
        gl.viewport(0,0,width,height);
        const aspect=width/height,halfFov=17*Math.PI/180,f=1/Math.tan(halfFov),near=0.1,far=80;
        aspectRatio=aspect;
        cameraDistance=2.45*1.08/Math.sin(Math.atan(Math.tan(halfFov)*Math.min(1,aspect)));view[14]=-cameraDistance;
        projection.fill(0);projection[0]=f/aspect;projection[5]=f;projection[10]=(far+near)/(near-far);projection[11]=-1;projection[14]=2*far*near/(near-far);
      },
      draw(){
        updateGeometry();
        rotation(ry,1,tilt[1]+Math.sin(time*0.17)*0.28+pointer[0]*0.24);
        rotation(rx,0,tilt[0]+Math.cos(time*0.13)*0.1+pointer[1]*0.2);rotation(rz,2,tilt[2]+time*0.075);
        multiply(temp1,rx,rz);multiply(model,ry,temp1);
        model[12]=0.18*cropBlend;model[13]=-0.42*cropBlend;
        const focal=(1+2.4*cropBlend)/Math.tan(17*Math.PI/180);
        projection[0]=focal/aspectRatio;projection[5]=focal;
        stage.style.setProperty('--metal-background-progress',String(cropBlend));
        multiply(temp2,view,model);multiply(mvp,projection,temp2);
        gl.uniformMatrix4fv(modelLocation,false,model);gl.uniformMatrix4fv(mvpLocation,false,mvp);gl.uniform2f(pointerLocation,pointer[0],pointer[1]);gl.uniform1f(cameraLocation,cameraDistance);
        gl.uniform3fv(lightALocation,lightA);gl.uniform3fv(lightBLocation,lightB);
        gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0);
      }
    };
    canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();showFallback();});
    canvas.hidden=false;if(fallback)fallback.hidden=true;stage.dataset.metalReady='true';
    request();
  } catch (_) { showFallback(); request(); }
})();
