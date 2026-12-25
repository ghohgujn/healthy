/* Общий рендер на видеокарте: цельное пламя, шёлк внутри шара калорий и объёмные медали.
   Один скрытый WebGL-холст на всё приложение (у телефонов жёсткий предел на их число), готовый кадр копируется
   в обычные холсты на странице. Элементы: <hf-fire tier live big> и <hf-medal id live|hi>.
   Пауза вне экрана, в фоне и под открытым окном; «меньше движения» — один неподвижный кадр. */
window.HFGL = (() => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), TAU = Math.PI * 2;
  let cv = null, gl = null, dead = false, progs = {}, quad = null, texs = new Map(), meshes = new Map();
  function boot() {
    if (gl || dead) return gl;
    cv = document.createElement('canvas'); cv.width = cv.height = 64;
    gl = cv.getContext('webgl', { alpha: true, antialias: true, depth: true, premultipliedAlpha: true, powerPreference: 'low-power' });
    if (!gl) { dead = true; return null; }
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); progs = {}; quad = null; texs = new Map(); meshes = new Map(); });
    return gl;
  }
  function prog(name) {
    if (progs[name]) return progs[name];
    const [vs, fs] = SRC[name], p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`${name}: ${gl.getShaderInfoLog(s)}`);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p); const u = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; i < n; i++) { const k = gl.getActiveUniform(p, i).name; u[k] = gl.getUniformLocation(p, k); }
    return progs[name] = { p, u, a: k => gl.getAttribLocation(p, k) };
  }
  // подготовить кадр w×h; холст только растёт, чтобы не пересоздавать буфер на каждый элемент
  function begin(w, h) {
    if (!boot() || gl.isContextLost()) return false;
    if (cv.width < w || cv.height < h) { cv.width = Math.max(cv.width, w); cv.height = Math.max(cv.height, h); }
    gl.viewport(0, 0, w, h); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    return true;
  }
  const end = (x, w, h, dx = 0, dy = 0, dw = w, dh = h) => x.drawImage(cv, 0, cv.height - h, w, h, dx, dy, dw, dh);
  const rgb = s => { const n = parseInt(s.slice(1), 16); return [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };

  /* ---------- шейдеры ---------- */
  const NOISE = `precision highp float;
    float hash(vec2 p){ p=fract(p*vec2(123.34,345.45)); p+=dot(p,p+34.345); return fract(p.x*p.y); }
    float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y); }`;
  const FLAT = 'attribute vec2 p; void main(){ gl_Position=vec4(p,0.,1.); }';
  const FIRE = `${NOISE}
    uniform vec2 res; uniform float t,big,pw,seed; uniform vec3 a,b,c;
    float smax(float x,float y,float k){ float h=clamp(.5+.5*(x-y)/k,0.,1.); return mix(y,x,h)+k*h*(1.-h); }
    // одно тело: круглое основание, тонкий вершок, который ведёт из стороны в сторону
    float body(vec2 p,float H,float W,float ph,float lick){
      float y=p.y/H, s=clamp(y,0.,1.);
      float cx=pow(s,1.6)*(.60*sin(y*2.4-t*1.8+ph)+.36*sin(y*4.4-t*2.7+ph*1.7))*.17*H, x=p.x-cx;
      float side=x/sqrt(x*x+.006), ax=abs(x);
      // языки: по краям снизу вверх бегут волны; наклон фазы загибает их кверху
      float u=y-ax*1.55, q=u*(7.4+side*.9)-t*(2.7+side*.35)+side*1.55+ph;
      float wv=pow(.5+.5*sin(q),1.7)+.35*(noise(vec2(u*3.2+side*4.,t*.7+ph))-.5);
      float prof=2.60*pow(s,.56)*pow(1.-s,1.22)*(1.+(noise(vec2(p.x*1.5+ph,y*1.8-t*1.2))-.5)*.30*s);
      return W*prof+lick*wv*smoothstep(.10,.52,s)*(1.-smoothstep(.62,1.,s))-ax-max(0.,max(-y,y-1.))*H;
    }
    void main(){
      vec2 uv=gl_FragCoord.xy/res; float asp=res.x/res.y;
      vec2 p=big>.5?vec2((uv.x-.5)*asp,uv.y-.13)/.78:vec2((uv.x-.5)*asp*1.03,uv.y*1.03-.015);
      float br=.5+.5*sin(t*1.3+seed), d=body(p,.91+.09*br,.315,seed,.066+.026*pw);
      float aa=1.15/res.y/(big>.5?.78:.97), al=smoothstep(-aa,aa,d);
      // жар: своя капля в глубине, она дышит отдельно, между слоями нет границ
      float core=body(p-vec2(0.,.035),.60+.07*sin(t*1.9+seed+.7),.20,seed+1.1,.012);
      float flow=noise(vec2(p.x*3.+seed,p.y*2.4-t*1.1)+.8*noise(vec2(p.x*2.+4.,p.y*1.8-t*.7)))-.5;
      float h=smoothstep(-.02,.30,d)*.50+smoothstep(-.13,.17,core)*.62+(.22-p.y)*.30+flow*.20;
      vec3 col=mix(a,b,smoothstep(.02,.52,h)); col=mix(col,c,smoothstep(.50,1.02,h)); col=mix(col,vec3(1.),smoothstep(.95,1.35,h)*.6);
      float rr=length((uv-vec2(.5,.44))*vec2(asp,1.)/vec2(asp,1.)*vec2(2.,1.9));
      float glow=big>.5?exp(-max(0.,-d)*9.)*(.20+.07*br)*smoothstep(1.,.35,rr):0.;
      gl_FragColor=vec4(col*al+b*glow*(1.-al), al+glow*(1.-al)*.9);
    }`;
  const SILK = `${NOISE}
    uniform vec2 res; uniform float t,fill,hot; uniform vec3 a,b,c,d;
    void main(){
      vec2 p=(gl_FragCoord.xy/res-.5)*2.; float r=length(p), aa=2.4/res.x;
      // выпуклость: к краю рисунок сжимается, как на настоящем шаре
      vec2 q=p*(.80+.42*r*r*r);
      float s=t*(.30+.22*fill);
      for(int i=1;i<5;i++){ float k=float(i); q+=vec2(.50/k*sin(k*1.35*q.y+s*1.1+k*1.7),.50/k*cos(k*1.25*q.x-s*.9+k*2.3)); }
      // три широкие ленты цвета переливаются друг в друга, без грязных смесей
      float v=.5+.5*sin(q.x*1.5+q.y*1.0+s*.55), w=.5+.5*sin(q.y*1.8-q.x*.9-s*.42+1.4), z=.5+.5*sin(q.x*2.1-q.y*1.4+s*.36+3.1);
      vec3 col=mix(a,b,smoothstep(.10,.75,v)); col=mix(col,c,smoothstep(.52,.98,w)*.88); col=mix(col,d,smoothstep(.62,1.,z)*(.80+hot*.20));
      // складки шёлка: мягкий свет на гребне, лёгкая тень в глубине
      float f=sin(q.x*2.1-q.y*1.6+s*.9); col+=(1.-col)*pow(max(0.,f),5.)*.34; col*=1.-pow(max(0.,-f),3.)*.12;
      col*=1.03-.16*smoothstep(.45,1.,r); col=mix(col,vec3(1.),smoothstep(.72,1.,r)*.30*(.55+.45*p.y));
      float al=smoothstep(1.,1.-aa,r); gl_FragColor=vec4(col*al,al);
    }`;
  const MVS = `attribute vec3 p,n; attribute float side; uniform mat3 rot; uniform float asp; varying vec3 vp,vn; varying float vs;
    void main(){ vec3 q=rot*p; vp=p; vn=n; vs=side; float z=5.2-q.z; gl_Position=vec4(q.x*4.75/asp,q.y*4.75,(z-5.2)*.5*z,z); }`;
  const MFS = `precision highp float; varying vec3 vp,vn; varying float vs; uniform mat3 rot; uniform vec3 tint; uniform float got,dark; uniform sampler2D nf,cf,nb;
    float strip(float x,float c,float w,float s){ return smoothstep(w+s,w-s,abs(x-c)); }
    // студийный свет: большой софтбокс сверху, два узких по бокам, тёмный пол
    float env(vec3 r,float g){
      float e=mix(.26,.66,smoothstep(-.7-g,.75+g,r.y))+.34*smoothstep(.72,1.,r.z);
      e+=1.15*strip(r.y,.62,.20,.10+g)*strip(r.x,-.10,.62,.18+g);
      e+=.95*strip(r.x,-.74,.09,.05+g)*smoothstep(-.8,.0,r.y);
      e+=.60*strip(r.x,.80,.06,.05+g);
      e-=.26*strip(r.y,-.42,.10,.10+g);
      return max(e,.05);
    }
    void main(){
      vec3 N=normalize(vn), base=N; float en=0.,ao=1.; vec3 ec=vec3(0.);
      if(vs>.5){ vec2 uv=vec2(.5+vp.x/2.1,.5-vp.y/2.1); vec4 q=texture2D(nf,uv); vec3 m=vec3(q.xy*2.-1.,0.)*1.0; m.z=sqrt(max(.04,1.-dot(m.xy,m.xy))); N=normalize(m); ao=q.z; en=q.w; ec=texture2D(cf,uv).rgb; }
      else if(vs<-.5){ vec2 uv=vec2(.5-vp.x/2.1,.5-vp.y/2.1); vec4 q=texture2D(nb,uv); vec3 m=vec3(q.xy*2.-1.,0.); m.z=sqrt(max(.04,1.-dot(m.xy,m.xy))); N=normalize(vec3(-m.x,m.y,-m.z)); ao=q.z; }
      vec3 W=normalize(rot*N), F=normalize(rot*base), V=vec3(0.,0.,1.), R=reflect(-V,W);
      float e=env(R,.05), wide=env(R,.30), fr=pow(1.-max(0.,W.z),3.);
      float m=mix(wide,e,.62); vec3 met=tint*m; met=mix(met*met*1.05+met*.22,met,smoothstep(.10,.70,m)); met+=vec3(1.,.98,.94)*pow(max(0.,m-.78),1.5)*.75; met+=fr*.18;
      // эмаль: цвет, мягкая тень рельефа и тонкий слой лака
      float dif=clamp(dot(W,normalize(vec3(-.32,.62,.72))),0.,1.); vec3 S=normalize(mix(W,F,.55)); float coat=env(reflect(-V,S),.10);
      vec3 enm=ec*(.50+.66*dif)+vec3(1.)*(.035+.40*pow(1.-max(0.,S.z),3.))*coat+vec3(1.)*pow(max(0.,coat-.95),1.4)*.28;
      vec3 raw=tint*(.30+.34*wide)*.9;
      vec3 col=mix(met,mix(raw,enm,got),en)*mix(.42,1.,ao);
      if(got<.5) col=mix(col,vec3(dot(col,vec3(.33))),.4)*(dark>.5?.72:1.);
      gl_FragColor=vec4(pow(clamp(col,0.,1.),vec3(.94)),1.);
    }`;
  const SRC = { fire: [FLAT, FIRE], silk: [FLAT, SILK], medal: [MVS, MFS] };

  function flat(name, x, w, h, set, ...to) {
    if (!begin(w, h)) return false;
    const P = prog(name); gl.useProgram(P.p); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    if (!quad) { quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); }
    gl.bindBuffer(gl.ARRAY_BUFFER, quad); const a = P.a('p'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(P.u.res, w, h);
    for (const k in set) Array.isArray(set[k]) ? gl.uniform3fv(P.u[k], set[k]) : gl.uniform1f(P.u[k], set[k]);
    gl.drawArrays(gl.TRIANGLES, 0, 3); end(x, w, h, ...to); return true;
  }

  /* ---------- медаль: сетка по контуру r(θ) ---------- */
  const SEG = 240, TH = 0.12, BV = 0.055;
  function mesh(key, r) {
    if (meshes.has(key)) return meshes.get(key);
    const v = [], ix = [], ring = (inset, z, nz, no, side) => { const at = v.length / 7;
      for (let i = 0; i <= SEG; i++) { const a = i / SEG * TAU, R = r(a), d = (r(a + 0.004) - r(a - 0.004)) / 0.008, cs = Math.cos(a), sn = Math.sin(a); let nx = R * cs + d * sn, ny = R * sn - d * cs; const l = Math.hypot(nx, ny); nx /= l; ny /= l;
        v.push(R * cs - nx * inset, R * sn - ny * inset, z, nx * no, ny * no, nz, side); } return at; };
    const join = (a, b) => { for (let i = 0; i < SEG; i++) ix.push(a + i, b + i, a + i + 1, a + i + 1, b + i, b + i + 1); };
    const cap = (at, z, side) => { const c = v.length / 7; v.push(0, 0, z, 0, 0, Math.sign(z), side); for (let i = 0; i < SEG; i++) ix.push(c, at + i, at + i + 1); };
    cap(ring(BV, TH, 1, 0, 1), TH, 1); cap(ring(BV, -TH, -1, 0, -1), -TH, -1);
    let prev = -1; const K = 6;
    for (let k = 0; k <= K; k++) { const f = k / K * Math.PI / 2, at = ring(BV * (1 - Math.sin(f)), TH - BV * (1 - Math.cos(f)), Math.cos(f), Math.sin(f), 0); if (prev >= 0) join(prev, at); prev = at; }
    for (let k = 0; k <= K; k++) { const f = Math.PI / 2 - k / K * Math.PI / 2, at = ring(BV * (1 - Math.sin(f)), -TH + BV * (1 - Math.cos(f)), -Math.cos(f), Math.sin(f), 0); join(prev, at); prev = at; }
    const vb = gl.createBuffer(), ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW);
    const m = { vb, ib, n: ix.length }; meshes.set(key, m); return m;
  }
  function blur(src, n, r) {   // два прохода скользящего среднего — гладкий склон рельефа
    let a = src, b = new Float32Array(n * n); const w = 1 / (2 * r + 1);
    for (let pass = 0; pass < 4; pass++) { const hor = pass % 2 === 0, st = hor ? 1 : n, ln = hor ? n : 1;
      for (let y = 0; y < n; y++) { let s = 0; const o = y * ln; for (let i = -r; i <= r; i++) s += a[o + Math.max(0, Math.min(n - 1, i)) * st];
        for (let i = 0; i < n; i++) { b[o + i * st] = s * w; s += a[o + Math.min(n - 1, i + r + 1) * st] - a[o + Math.max(0, i - r) * st]; } }
      const t = a === src ? new Float32Array(n * n) : a; a = b; b = t; }
    return a;
  }
  const ss = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  // рисунок грани → карта нормалей + затенение + маска эмали
  function bake(spec, n, back) {
    const mk = () => { const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d', { willReadFrequently: true }); x.setTransform(n / 2.1, 0, 0, n / 2.1, n / 2, n / 2); return x; };
    const H = mk(), C = mk(); H.fillStyle = '#000'; H.fillRect(-2, -2, 4, 4); C.fillStyle = '#888'; C.fillRect(-2, -2, 4, 4); H.fillStyle = H.strokeStyle = '#fff'; H.lineCap = H.lineJoin = 'round';
    (back ? spec.back : spec.art)(H, C);
    const hd = H.getImageData(0, 0, n, n).data, h = new Float32Array(n * n), mask = new Float32Array(n * n), ink = new Float32Array(n * n), bead = !back && spec.bead;
    for (let j = 0, i = 0; j < n; j++) for (let k = 0; k < n; k++, i++) {
      const px = (k + 0.5 - n / 2) * 2.1 / n, py = -(j + 0.5 - n / 2) * 2.1 / n, a = Math.atan2(py, px), s = Math.hypot(px, py) / spec.r(a), g = hd[i * 4] / 255, inn = 1 - ss(0.79, 0.81, s);
      let z = 0.30 + 0.70 * ss(0.795, 0.835, s) - 0.25 * ss(0.905, 0.925, s) * (1 - ss(0.945, 0.965, s)) * (bead ? 0 : 1);
      if (bead) z -= 0.42 * ss(0.845, 0.86, s) * (1 - ss(0.925, 0.94, s)) * (0.5 - 0.5 * Math.cos(a * bead)) ;
      h[i] = z + g * (back ? -0.22 : 0.55) * inn; ink[i] = back ? g * inn : 0; mask[i] = back ? 0 : inn * (1 - ss(0.22, 0.42, g));
    }
    const f = blur(h, n, Math.max(1, Math.round(n / 300))), wd = blur(h, n, Math.round(n / 34)), out = new Uint8Array(n * n * 4), k = n / 2.1 * 0.036;
    for (let j = 0, i = 0; j < n; j++) for (let q = 0; q < n; q++, i++) {
      let nx = -(f[j * n + Math.min(n - 1, q + 1)] - f[j * n + Math.max(0, q - 1)]) * k, ny = (f[Math.min(n - 1, j + 1) * n + q] - f[Math.max(0, j - 1) * n + q]) * k; const l = Math.hypot(nx, ny, 1);
      out[i * 4] = 127.5 + nx / l * 127.5; out[i * 4 + 1] = 127.5 + ny / l * 127.5; out[i * 4 + 2] = 255 * Math.max(0, Math.min(1, (1 - (wd[i] - f[i]) * (back ? 0.5 : 1.5)) * (1 - 0.72 * ink[i]))); out[i * 4 + 3] = mask[i] * 255;
    }
    return { nrm: out, col: back ? null : new Uint8Array(C.getImageData(0, 0, n, n).data.buffer) };
  }
  function tex(data, n) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, data); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  function faces(spec, n) {
    const key = `${spec.id}|${n}|${spec.stamp || ''}`; let t = texs.get(key);
    if (t) { texs.delete(key); texs.set(key, t); return t; }
    const f = bake(spec, n, false); t = { nf: tex(f.nrm, n), cf: tex(f.col, n), nb: null, n }; texs.set(key, t);
    if (texs.size > 14) { const [k0, o] = texs.entries().next().value; texs.delete(k0); for (const q of [o.nf, o.cf, o.nb]) if (q) gl.deleteTexture(q); }
    return t;
  }
  function medal(x, w, h, spec, { rx = 0, ry = 0, n = 256, got = true } = {}) {
    if (!begin(w, h)) return false;
    const P = prog('medal'), M = mesh(spec.shape, spec.r), T = faces(spec, n), bk = Math.cos(ry) < 0.35; if (bk && !T.nb) T.nb = tex(bake(spec, n, true).nrm, n);
    gl.useProgram(P.p); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    gl.bindBuffer(gl.ARRAY_BUFFER, M.vb); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, M.ib);
    for (const [k, s, o] of [['p', 3, 0], ['n', 3, 12], ['side', 1, 24]]) { const a = P.a(k); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, s, gl.FLOAT, false, 28, o); }
    [T.nf, T.cf, T.nb || T.nf].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); }); gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(P.u.nf, 0); gl.uniform1i(P.u.cf, 1); gl.uniform1i(P.u.nb, 2);
    const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx);
    gl.uniformMatrix3fv(P.u.rot, false, [cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy]);
    gl.uniform3fv(P.u.tint, got ? spec.tint : [0.62, 0.64, 0.66]); gl.uniform1f(P.u.got, got ? 1 : 0); gl.uniform1f(P.u.dark, isDark() ? 1 : 0); gl.uniform1f(P.u.asp, w / h);
    gl.drawElements(gl.TRIANGLES, M.n, gl.UNSIGNED_SHORT, 0); end(x, w, h); return true;
  }
  const isDark = () => { const c = getComputedStyle(document.body).color.match(/[\d.]+/g); return c && +c[0] > (c[0] > 1 ? 128 : 0.5); };

  /* ---------- элементы на странице и общий цикл ---------- */
  const live = new Set(); let raf = 0;
  const io = new IntersectionObserver(es => { for (const e of es) { e.target.seen = e.isIntersecting; } wake(); }, { rootMargin: '60px' });
  function wake() { if (!raf && live.size && !document.hidden) raf = requestAnimationFrame(loop); }
  function loop(ms) {
    raf = 0; if (document.hidden) return; const lock = document.body.style.overflow === 'hidden'; let any = false, still = 1;
    for (const e of live) {
      if (!e.seen || (lock && !e.inDialog)) { any ||= e.seen; continue; }
      if (e.still) { if (still-- > 0) { e.paint(ms); live.delete(e); } any = true; continue; }   // неподвижные — по одному за кадр, чтобы список не «моргал» подвисанием
      any = true; if (ms - (e.last || 0) < (e.fast ? 14 : 24)) continue; const dt = Math.min(0.05, (ms - (e.last || ms)) / 1000); e.last = ms; e.paint(ms, dt);
    }
    if (any) raf = requestAnimationFrame(loop);
  }
  document.addEventListener('visibilitychange', wake);
  class Base extends HTMLElement {
    connectedCallback() {
      if (!this.cv) { this.cv = document.createElement('canvas'); this.x = this.cv.getContext('2d'); this.textContent = ''; this.append(this.cv); this.setAttribute('aria-hidden', 'true'); this.seed = Math.random() * 6; }
      this.inDialog = !!this.closest('[role=dialog], .sheet-wrap'); this.seen = false; this.setup?.(); live.add(this); io.observe(this); wake();
    }
    disconnectedCallback() { live.delete(this); io.unobserve(this); this.stop?.(); }
    again() { live.add(this); this.last = 0; wake(); }
    size(cap = 3) { const d = Math.min(cap, devicePixelRatio || 1), w = Math.max(8, Math.round(this.clientWidth * d)), h = Math.max(8, Math.round(this.clientHeight * d)); if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; } else this.x.clearRect(0, 0, w, h); return [w, h]; }
  }
  const GRAY = ['#9aa19c', '#b9bfba', '#d9ddda'];
  class Fire extends Base {
    get still() { return calm.matches || !this.hasAttribute('live'); }
    paint(ms) {
      const [w, h] = this.size(), i = +this.getAttribute('tier'), c = (i >= 0 ? HFFlame.TIERS[i].c : GRAY).map(rgb), big = this.hasAttribute('big');
      const o = { t: this.still ? 1.1 : ms / 1000 * (0.92 + Math.max(0, i) * 0.03), seed: this.still ? 0.6 : this.seed, big: big ? 1 : 0, pw: Math.max(0, i) / 8, a: c[0], b: c[1], c: c[2] };
      if (!flat('fire', this.x, w, h, o)) plain(this.x, w, h, this.still ? 0 : ms / 1000, i >= 0 ? HFFlame.TIERS[i].c : GRAY);
    }
  }
  // нет WebGL — одно цельное пламя обычным холстом
  function plain(x, w, h, t, c) {
    const s = Math.min(w, h * 0.8) / 2, k = Math.sin(t * 2) * s * 0.14, g = x.createRadialGradient(w / 2, h * 0.74, 0, w / 2, h * 0.7, h * 0.62); g.addColorStop(0, c[2]); g.addColorStop(0.45, c[1]); g.addColorStop(1, c[0]);
    x.fillStyle = g; x.beginPath(); x.moveTo(w / 2 + k, h * 0.04); x.bezierCurveTo(w / 2 + s * 0.2 - k, h * 0.3, w / 2 + s * 0.9, h * 0.45, w / 2 + s * 0.8, h * 0.72); x.bezierCurveTo(w / 2 + s * 0.7, h * 1.02, w / 2 - s * 0.7, h * 1.02, w / 2 - s * 0.8, h * 0.72); x.bezierCurveTo(w / 2 - s * 0.9, h * 0.45, w / 2 - s * 0.3 + k, h * 0.35, w / 2 + k, h * 0.04); x.fill();
  }
  const thumbs = new Map();
  class Medal extends Base {
    static observedAttributes = ['mid', 'got'];
    attributeChangedCallback(k, a, b) { if (a !== null && a !== b && this.cv) this.again(); }
    get spec() { return HFMedals.spec(this.getAttribute('mid')); }
    get got() { return this.hasAttribute('got'); }
    get hi() { return this.hasAttribute('hi'); }
    get fast() { return this.hi; }
    get still() { return !this.hi && (calm.matches || !this.hasAttribute('live')); }
    setup() {
      if (!this.hi) return;
      Object.assign(this, { ry: calm.matches ? 0 : this.hasAttribute('spin') ? -Math.PI * 4 : -1.2, rx: 0, vy: 0, vx: 0, home: 0, drag: false, res: 256, born: 0 });
      if (this.bound) return; this.bound = true; let px = 0, py = 0, moved = 0;
      this.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });   // не тянуть шторку вместе с медалью
      this.addEventListener('pointerdown', e => { this.drag = true; moved = 0; px = e.clientX; py = e.clientY; this.vy = this.vx = 0; this.setPointerCapture?.(e.pointerId); });
      this.addEventListener('pointermove', e => { if (!this.drag) return; const dx = e.clientX - px, dy = e.clientY - py; px = e.clientX; py = e.clientY; moved += Math.abs(dx) + Math.abs(dy); this.ry += dx * 0.0115; this.rx = Math.max(-0.9, Math.min(0.9, this.rx + dy * 0.008)); this.vy = this.vy * 0.5 + dx * 0.35; });
      const up = () => { if (!this.drag) return; this.drag = false; if (moved < 6) this.flip(); else this.home = Math.round((this.ry + this.vy * 0.28) / Math.PI) * Math.PI; };
      this.addEventListener('pointerup', up); this.addEventListener('pointercancel', up);
    }
    flip() { this.home = Math.round(this.ry / Math.PI) * Math.PI + Math.PI; if (calm.matches) { this.ry = this.home; } }
    paint(ms, dt = 0) {
      const spec = this.spec; if (!spec) return; const got = this.got;
      if (this.hi) {
        const [w, h] = this.size(2.5); this.born ||= ms;
        if (this.res < 1024 && ms - this.born > 700 && !this.drag) this.res = 1024;
        if (!this.drag && !calm.matches) { const far = this.home - this.ry; this.vy += (far * 17 - this.vy * 5.2) * dt; this.ry += this.vy * dt; this.rx += -this.rx * Math.min(1, dt * 4); }
        const idle = calm.matches || this.drag ? 0 : Math.sin(ms / 1400) * 0.17, tl = (window.HFLiquid?.state.tilt || 0) * 0.7;
        if (!medal(this.x, w, h, spec, { rx: this.rx + (calm.matches ? 0 : Math.sin(ms / 1900) * 0.06), ry: this.ry + idle + tl, n: this.res, got })) flatMedal(this.x, w, h, spec, got);
        return;
      }
      if (!this.still) { const [w, h] = this.size(); if (!medal(this.x, w, h, spec, { rx: 0.1, ry: Math.sin(ms / 1500 + this.seed) * 0.42 + (window.HFLiquid?.state.tilt || 0) * 0.6, got })) flatMedal(this.x, w, h, spec, got); return; }
      const [w, h] = this.size(), key = `${spec.id}|${got}|${w}|${isDark()}`; let c = thumbs.get(key);
      if (!c) { c = document.createElement('canvas'); c.width = w; c.height = h; const cx = c.getContext('2d'); if (!medal(cx, w, h, spec, { rx: 0.12, ry: -0.3, got })) flatMedal(cx, w, h, spec, got); if (thumbs.size > 90) thumbs.clear(); thumbs.set(key, c); }
      this.x.drawImage(c, 0, 0);
    }
  }
  function flatMedal(x, w, h, spec, got) {
    x.save(); x.translate(w / 2, h / 2); x.scale(w / 2.2, h / 2.2); const o = new Path2D(); for (let i = 0; i <= 120; i++) { const a = i / 120 * TAU, r = spec.r(a); o.lineTo(Math.cos(a) * r, -Math.sin(a) * r); }
    x.fillStyle = got ? `rgb(${spec.tint.map(v => Math.round(v * 225))})` : '#a9afab'; x.fill(o); x.scale(0.82, 0.82); x.clip(o); if (got) { const n = document.createElement('canvas').getContext('2d'); spec.art(n, x); x.fillStyle = x.strokeStyle = '#fff'; } spec.art(x, document.createElement('canvas').getContext('2d')); x.restore();
  }
  customElements.define('hf-fire', Fire); customElements.define('hf-medal', Medal);
  return { flat, rgb, medal, wake, get ok() { return !!boot(); }, get state() { return { live: live.size, running: !!raf, tex: texs.size, buf: cv && [cv.width, cv.height] }; } };
})();
