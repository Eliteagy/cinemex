// The G1 sphere of light, drawn with WebGL 2. Ported from the G1 assistant (webui/esfera.js), so it is
// the same ball: sound leaves it when G1 speaks and enters it when the user speaks.
// Here it has no clock of its own: G1Ball.tsx calls frame() and copies the picture where it is needed.

// white at rest, ice while the user speaks, violet while it thinks, ember when it speaks, amber on error
const COR = { ouve: [.86, .93, 1], tu: [.10, .62, 1], pensa: [.62, .20, 1], fala: [1, .17, .04], erro: [1, .62, .05], dorme: [.35, .38, .45] };
const G1Cor = {
  novo: () => ({ a: COR.ouve, b: COR.ouve, o: 1, n: 'ouve', cala: 0 }),
  passo(c, e, tu, dt) {
    c.cala = tu ? .9 : Math.max(0, c.cala - dt);   // short breaths do not switch the colour back
    const n = e === 'SPEAKING' ? 'fala' : e === 'THINKING' ? 'pensa' : e === 'ERROR' ? 'erro' : e === 'SLEEPING' ? 'dorme' : c.cala ? 'tu' : 'ouve';
    if (n !== c.n) { c.a = c.o > .5 ? c.b : c.a; c.b = COR[n]; c.o = 0; c.n = n; }
    c.o = Math.min(1, c.o + dt * 1.7);
  },
};

/** @param {number} size side of the square picture, in pixels. Returns null without WebGL 2. */
export function createSphere(size = 320) {
  const NF = 3000, NP = 1100, NH = 48, SEG = 7;
  const COMUM = `#version 300 es
precision highp float; uniform vec2 R,V,C,m; uniform vec3 corA,corB; uniform float onda,e,T,voz,tu,pensa,dorme,ar,some,luz,H[${NH}],Hu[${NH}],px;
float hv(float i){i=clamp(i,0.,${NH - 2}.);int a=int(i);return mix(H[a],H[a+1],fract(i));}
float hu(float i){i=clamp(i,0.,${NH - 2}.);int a=int(i);return mix(Hu[a],Hu[a+1],fract(i));}
vec3 cor(vec2 q){return mix(corA,corB,smoothstep(onda*2.6,onda*2.6-.45,length(q)));}
vec4 tela(vec3 p){float z=6./(6.-p.z);return vec4((V+(C+(p.xy-C)*z)*e)/R*2.-1.,0,1);}
`;
  // threads: d = place on the sphere + chance, g = leg (0-7, 8 abdomen, 9 head), place along it, side, chance
  const FV = COMUM + `layout(location=0) in vec2 q; layout(location=1) in vec4 d; layout(location=2) in vec4 g; out float a,l; out vec3 c; uniform vec3 A[8],M[8],B[8]; uniform vec2 rumo; uniform float giro;
vec3 roda(vec3 p){float c=cos(giro),s=sin(giro);p.xz=vec2(c*p.x-s*p.z,s*p.x+c*p.z);float u=cos(.32),v=sin(.32);p.yz=vec2(u*p.y-v*p.z,v*p.y+u*p.z);return p;}
vec3 onde(vec3 D,float k){
  float n=.5+.5*sin(D.x*7.+T*2.1+4.*sin(D.y*5.-T*1.3)+D.z*6.),lag=acos(min(1.,abs(D.x)))/1.571,c=d.w*d.w;
  float sai=hv(lag*16.)*voz,entra=hu((1.-lag)*16.)*tu,fora=.05+.34*c*(.35+.65*n)*(1.-.6*dorme)+sai*(.10+.62*c*n)+.05*pensa,dentro=.04+.13*d.w*n+entra*(.10+.60*d.w*n);
  vec3 p=D*mix(1.-dentro,1.+fora*(1.-.7*tu),k)*(1.-.94*some);
  float w=(pensa*.55*k+.9*some)+.05*sin(T+d.w*9.)*k,cs=cos(w),sn=sin(w); p.xy=vec2(cs*p.x-sn*p.y,sn*p.x+cs*p.y);
  vec2 f=m-p.xy; p.xy+=normalize(f+1e-4)*.34*k*exp(-2.6*dot(f,f))*(1.-dorme)*(.4+.6*d.w);   // threads lean to the mouse
  p.xy+=C;
  if(ar>.001){ vec3 Q; int i=int(g.x); vec2 t=vec2(-rumo.y,rumo.x);
    if(i<8){ float u=clamp(g.y+(k-.5)*.10,0.,1.),v=1.-u; Q=v*v*A[i]+2.*u*v*M[i]+u*u*B[i]; vec2 x=normalize(v*(M[i]-A[i]).xy+u*(B[i]-M[i]).xy+1e-4); float gr=(.036*pow(v,1.2)+.024*exp(-90.*(u-.48)*(u-.48))+.003);
      Q.xy+=vec2(-x.y,x.x)*g.z*gr; Q.xy+=vec2(-x.y,x.x)*sign(g.z)*k*step(.72,g.w)*(.022+.16*(voz*hv(u*14.)+tu*hu((1.-u)*14.))); }
    else if(i==8){ Q=vec3(C-rumo*.30,.15)+D*(.345+k*(.03+.09*c+.30*(sai+entra)*d.w)); }
    else Q=vec3(C+rumo*.17,.18)+D*(.17+k*(.02+.06*c));
    float s=smoothstep(g.w*.35,g.w*.35+.65,ar); p=mix(p,Q,s); p.xy+=t*sin(s*3.1416)*.35*(d.w-.5); }
  return p;}
void main(){ vec3 D=roda(d.xyz),w0=onde(D,q.y); c=cor(w0.xy-C); vec4 a0=tela(w0),a1=tela(onde(D,q.y+.06)); vec2 t=(a1.xy-a0.xy)*R; float L=length(t); t=L>1e-5?t/L:vec2(1,0);
  float borda=1.-abs(D.z),f=voz*hv(6.)+tu*hu(6.); a=mix((.10+.80*borda*borda)*(D.z<0.?.55:1.)*(.35+.65*d.w),.13+.30*d.w,ar)*(1.-.62*dorme)*(1.-some)*(1.+.7*f)*luz*mix(1.,.0,smoothstep(.55,1.,q.y)*.92); l=q.x*2.-1.;
  gl_Position=a0; gl_Position.xy+=vec2(-t.y,t.x)*(q.x*2.-1.)*px*(1.15-.6*q.y)*2./R; }`;
  const FF = `#version 300 es
precision highp float; in float a,l; in vec3 c; out vec4 o; void main(){float x=a*(1.-l*l);o=vec4(c*x+x*x*.30,x);}`;
  const PV = COMUM + `layout(location=1) in vec4 d; out float a; out vec3 k; uniform float giro;
void main(){ float c=cos(giro*.6+d.w*2.),s=sin(giro*.6+d.w*2.); vec3 D=vec3(c*d.x-s*d.z,d.y,s*d.x+c*d.z); float f=fract(d.w*7.+T*(.02+.10*voz+.16*tu)*(tu>voz?-1.:1.)),r=1.03+.46*f*(1.+.35*voz*hv(f*18.));
  vec3 p=D*r*(1.-.95*some)*mix(1.,.62,ar); k=cor(p.xy); p.xy+=C; gl_Position=tela(p); gl_PointSize=px*(1.3+1.5*fract(d.w*31.)); a=sin(f*3.1416)*(.12+.55*fract(d.w*17.))*(1.-.7*dorme)*(1.-some)*(1.-.6*ar)*(1.+1.2*(voz*hv(f*18.)+tu*hu(f*18.)))*luz; }`;
  const PF = `#version 300 es
precision highp float; in float a; in vec3 k; out vec4 o; void main(){float x=a*smoothstep(1.,.2,length(gl_PointCoord*2.-1.));o=vec4(k*x,x);}`;
  // the glow: ring, the bolt of voice inside, the sound that leaves or arrives, the light on the floor
  const GV = `#version 300 es
void main(){gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0,1);}`;
  const GF = COMUM + `out vec4 o; uniform vec2 rumo;
float h1(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
float ru(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+1.),f.x),f.y);}
float fb(vec2 p){return .55*ru(p)+.3*ru(p*2.1+3.)+.15*ru(p*4.3+7.);}
void main(){ vec2 w=(gl_FragCoord.xy-V)/e; float z=6./5.85,esc=mix(1.,.345,ar)*(1.-.93*some); vec2 c0=C-rumo*.30*ar; vec2 p=(w-c0)/esc; float r=length(p); if(r>2.3){o=vec4(0);return;}
  float an=atan(p.y,p.x),lag=abs(asin(clamp(p.y/max(r,1e-3),-1.,1.)))/1.571,sv=hv(lag*16.)*voz,su=hu((1.-lag)*16.)*tu; vec2 u=p/max(r,1e-3);
  float R0=1.+.012*sin(T*.9)*(1.-ar)+.05*sv*(fb(u*3.+T)-.3)-.045*su,n=fb(u*4.+vec2(T*.25,r*3.)),k=r-R0;
  float g=.42*exp(-k*k/.00050)*(.25+1.3*n)+.34*exp(-pow((k+.055+.03*n)/.026,2.))*n+.22*exp(-abs(k)/.075)*(.6+.6*n); g*=1.+.9*(sv+su);
  float dentro=smoothstep(1.,.9,r); g+=dentro*.10*pow(fb(p*2.2+vec2(T*.12,-T*.08)),2.)*(1.+2.*pensa);
  // bolt: from the middle out when G1 speaks, from the ring in when the user speaks, turning while it thinks
  float ga=pensa*T*1.1,cs=cos(ga),sn=sin(ga); vec2 b=vec2(cs*p.x+sn*p.y,cs*p.y-sn*p.x); b.y-=pensa*.30*sin(b.x*3.1+T*2.);
  float x=abs(b.x)/.97,ta=max(0.,1.-x*x),f=voz*hv(x*13.)+tu*hu((1.-x)*13.),raio=0.; ta*=sqrt(ta);
  if(x<1.&&some<.99) for(int i=0;i<6;i++){ float j=float(i),lado=j==0.?1.:.35+.75*f; if(j>0.&&f<.02&&j>2.)break;
    float y=ta*((ru(vec2(b.x*2.6+j*7.-T*.7,T*.5+j))-.5)*(.13+.05*j*.5)+f*(.44*sin(sqrt(b.x*b.x+.03)*(8.+j*2.3)-T*(voz>tu?7.:-7.)+j*1.9)*(.45+.55*ru(vec2(b.x*5.+j,T*2.)))+.30*(ru(vec2(b.x*13.-T*3.,j+T))-.5)));
    float q=abs(b.y-y),gr=.0035+.010*ru(vec2(b.x*4.-T*.6,j*3.))*(1.+f); raio+=lado*(j==0.?1.:.30)*(gr/(q+gr*.9)*.62*smoothstep(.34,.0,q)+.10*exp(-q*q/.006)*(.4+f)); }
  g+=raio*smoothstep(0.,.10,ta)*(1.-.72*dorme)*dentro;
  // sound in the air
  if(r>1.){ float a=(r-1.)*30.; g+=(.20*voz*hv(a+2.)+.17*tu*hu(26.-a))*exp(-(r-1.)*4.6)*(.5+.5*sin(r*70.-T*(voz>tu?16.:-16.)))*(.5+.8*n); }
  vec2 s=vec2(w.x,w.y+1.36); g+=.12*exp(-s.x*s.x*3.2-s.y*s.y*160.)*(1.-ar)*(1.+1.3*(voz*hv(14.)+tu*hu(14.)));
  vec2 t=vec2(-rumo.y,rumo.x),cb=w-C-rumo*.31; float ol=0.; for(int i=0;i<4;i++){float l=float(i)-1.5;ol+=exp(-dot(cb-t*l*.055+rumo*abs(l)*.02,cb-t*l*.055+rumo*abs(l)*.02)/.00030);} g+=ol*1.3*smoothstep(.7,1.,ar);
  g*=(1.-.55*dorme)*(1.-some*some)*luz*smoothstep(2.3,1.7,r); g=1.-exp(-g*1.35); g+=(h1(gl_FragCoord.xy+fract(T))-.5)/255.*step(.004,g); o=vec4(mix(cor(w-C),vec3(1),.80*smoothstep(.45,1.,g))*g,g); }`;

  const S = { e: 'LISTENING', nv: 0, voz: 0, tu: 0, pensa: 0, dorme: 0, luz: 1, T: 0, giro: 0, ar: 0, solta: 0, aranha: 0, some: 1, vai: 0, px: 0, py: 0, vx: 0, vy: 0, h: Math.PI / 2, x: 9, y: 9, mx: 9, my: 9, env: 0, folga: .30, guia: 0 };
  const tom = G1Cor.novo();
  const vista = { x: .5, y: .5, z: .74 }, H = new Float32Array(NH), Hu = new Float32Array(NH);
  const pernas = Array.from({ length: 8 }, (_, i) => ({ l: i % 2 ? -1 : 1, par: i >> 1, passo: 0, pe: null, b: [0, 0], a: [0, 0, 0], m: [0, 0, 0], alto: 0 }));
  let cv, gl, fio, uf, po, up, luzp, ul, vf, vz, acum = 0, morto = false;
  function prog(v, f) {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    const loc = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const k = gl.getActiveUniform(p, i).name.replace('[0]', ''); loc[k] = gl.getUniformLocation(p, k); }
    return [p, loc];
  }
  const v = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
  function passo(dt) {
    const fala = S.e === 'SPEAKING', ouve = S.e === 'LISTENING';
    S.env = v(S.env, S.nv, S.nv > S.env ? 38 : 13, dt); S.nv *= Math.exp(-9 * dt);
    S.voz = v(S.voz, fala ? 1 : 0, 7, dt); S.tu = v(S.tu, ouve ? 1 : 0, 7, dt);
    S.pensa = v(S.pensa, S.e === 'THINKING' ? 1 : 0, 3, dt); S.dorme = v(S.dorme, S.e === 'SLEEPING' || S.e === 'MUTED' ? 1 : 0, 1.8, dt); S.luz = v(S.luz, S.e === 'ERROR' ? .45 : 1, 3, dt);
    S.some = Math.max(0, Math.min(1, S.some + dt * (S.vai ? 1.9 : -1.5)));
    acum += dt; while (acum > 1 / 60) { acum -= 1 / 60; H.copyWithin(1, 0); Hu.copyWithin(1, 0); H[0] = fala ? S.env : 0; Hu[0] = ouve ? S.env : 0; }   // what was said, moment by moment
    S.T += dt * (.55 + .9 * S.env + .8 * S.pensa - .35 * S.dorme); S.giro += dt * (.10 + .30 * S.env + .9 * S.pensa - .06 * S.dorme);
    const caca = S.solta && S.dorme < .5, dx = (caca ? S.x : 0) - S.px, dy = (caca ? S.y : 0) - S.py, dist = Math.hypot(dx, dy);
    if (caca) S.aranha = 1; else if (dist < .06) S.aranha = 0;
    S.ar = v(S.ar, S.aranha, S.aranha ? 4.5 : 3.2, dt); if (S.ar < .002) S.ar = 0;
    const vm = S.aranha * (S.ar > .55 || !caca ? 1 : 0) * Math.min(4.6, Math.max(0, dist - (caca ? S.folga : 0)) * 3.6) * Math.max(1, .30 / vista.z);
    S.vx = v(S.vx, dx / (dist || 1) * vm, 8, dt); S.vy = v(S.vy, dy / (dist || 1) * vm, 8, dt); S.px += S.vx * dt; S.py += S.vy * dt; if (!S.aranha) { S.px = v(S.px, 0, 6, dt); S.py = v(S.py, 0, 6, dt); }
    const quer = Math.hypot(S.vx, S.vy) > .25 ? Math.atan2(S.vy, S.vx) : caca && dist > .1 ? Math.atan2(dy, dx) : S.h; S.h += Math.atan2(Math.sin(quer - S.h), Math.cos(quer - S.h)) * (1 - Math.exp(-7 * dt));
    const c = Math.cos(S.h), s = Math.sin(S.h), som = S.env * (S.voz + S.tu);
    for (const p of pernas) {   // eight legs in two groups that step in turns
      const g = S.h + p.l * [.50, 1.10, 1.90, 2.62][p.par], al = [1.12, .98, .98, 1.18][p.par] * (1 + .10 * som), av = Math.min(.13, .45 / (Math.hypot(S.vx, S.vy) + .01)), qx = S.px + Math.cos(g) * al + S.vx * av, qy = S.py + Math.sin(g) * al + S.vy * av;
      p.pe = p.pe && S.ar > .01 ? p.pe : [qx, qy]; const f = Math.hypot(qx - p.pe[0], qy - p.pe[1]);
      if (p.passo > 0) { const pressa = 1 + Math.hypot(S.vx, S.vy) / 4; p.passo -= dt * pressa / .13; const a = 1 - Math.exp(-24 * pressa * dt); p.pe[0] += (qx - p.pe[0]) * a; p.pe[1] += (qy - p.pe[1]) * a; } else if (f > .62 || (f > .16 && (p.par + (p.l > 0 ? 0 : 1)) % 2 === Math.floor(performance.now() / 140) % 2)) p.passo = 1;
      const longe = Math.hypot(qx - p.pe[0], qy - p.pe[1]); if (longe > .55) { p.pe[0] = qx - (qx - p.pe[0]) * .55 / longe; p.pe[1] = qy - (qy - p.pe[1]) * .55 / longe; }   // a leg never trails behind the run
      p.alto = p.passo > 0 ? Math.sin(Math.max(0, p.passo) * Math.PI) * .30 : 0;
      const o = [.20, .10, 0, -.10][p.par]; p.a = [S.px + c * o - s * p.l * .11, S.py + s * o + c * p.l * .11, .15];
      const nx = -(p.pe[1] - p.a[1]), ny = p.pe[0] - p.a[0], k = p.l * (p.par < 2 ? .44 : -.44);
      p.m = [(p.a[0] + p.pe[0]) / 2 + nx * k, (p.a[1] + p.pe[1]) / 2 + ny * k, 1.0 + p.alto]; p.b = [p.pe[0], p.pe[1], p.alto];
    }
    S.mx = v(S.mx, S.x, 10, dt); S.my = v(S.my, S.y, 10, dt);
  }
  function pinta() {
    const W = cv.width, A = cv.height, e = Math.min(W * .56, A * .5) * vista.z * 1.0, V = [vista.x * W, (1 - vista.y) * A];
    gl.viewport(0, 0, W, A); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); if (S.some >= 1) return;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const poe = (p, u) => {
      gl.useProgram(p); const f = (n, ...x) => u[n] && gl[`uniform${x.length}f`](u[n], ...x);
      f('R', W, A); f('V', ...V); f('C', S.px, S.py); f('m', S.ar > .1 ? 9 : S.mx - S.px, S.ar > .1 ? 9 : S.my - S.py); f('rumo', Math.cos(S.h), Math.sin(S.h)); f('px', Math.max(1, A / 1080 * 1.15)); f('corA', ...tom.a); f('corB', ...tom.b); f('onda', tom.o);
      for (const [k, x] of Object.entries({ e, T: S.T % 6283, voz: S.voz, tu: S.tu, pensa: S.pensa, dorme: S.dorme, ar: S.ar, some: S.some, luz: S.luz, giro: S.giro })) f(k, x);
      if (u.H) gl.uniform1fv(u.H, H); if (u.Hu) gl.uniform1fv(u.Hu, Hu);
      if (u.A) { gl.uniform3fv(u.A, pernas.flatMap((q) => q.a)); gl.uniform3fv(u.M, pernas.flatMap((q) => q.m)); gl.uniform3fv(u.B, pernas.flatMap((q) => q.b)); }
    };
    gl.bindVertexArray(vz); poe(luzp, ul); gl.enable(gl.SCISSOR_TEST); const q = 2.35 * e, X = V[0] + S.px * e, Y = V[1] + S.py * e; gl.scissor(Math.max(0, X - q | 0), Math.max(0, Y - q | 0), 2 * q | 0, 2 * q | 0); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.SCISSOR_TEST);
    gl.blendFunc(gl.ONE, gl.ONE); gl.bindVertexArray(vf); poe(fio, uf); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, SEG * 2 + 2, Math.round(NF * Math.min(1, .16 + vista.z * 1.6)));
    gl.bindVertexArray(vp); poe(po, up); gl.drawArrays(gl.POINTS, 0, NP);
  }
  let vp;
  try {
    cv = document.createElement('canvas'); cv.width = cv.height = size;
    gl = cv.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' }); if (!gl) throw Error('sem WebGL 2');
    [fio, uf] = prog(FV, FF); [po, up] = prog(PV, PF); [luzp, ul] = prog(GV, GF); vz = gl.createVertexArray();
    const buf = (d) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW); }, at = (i, n, div) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 0, 0); if (div) gl.vertexAttribDivisor(i, 1); };
    const esfera = (n) => Array.from({ length: n }, (_, i) => { const y = 1 - 2 * (i + .5) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [r * Math.cos(a), y, r * Math.sin(a), Math.random()]; }).sort(() => Math.random() - .5).flat();
    vf = gl.createVertexArray(); gl.bindVertexArray(vf); buf(Array.from({ length: SEG + 1 }, (_, i) => [0, i / SEG, 1, i / SEG]).flat()); at(0, 2); buf(esfera(NF)); at(1, 4, 1);
    buf(Array.from({ length: NF }, () => { const a = Math.random(); return [a < .74 ? Math.floor(Math.random() * 8) : a < .92 ? 8 : 9, Math.random(), Math.random() * 2 - 1, Math.random()]; }).flat()); at(2, 4, 1);
    vp = gl.createVertexArray(); gl.bindVertexArray(vp); buf(esfera(NP)); at(1, 4);
  } catch (e) { console.error('[G1] sphere did not start:', e); return null; }
  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); morto = true; });
  return {
    canvas: cv,
    get dead() { return morto; },
    /** True once it has fallen asleep: the picture no longer needs redrawing. */
    get still() { return S.dorme > .97 && S.some <= 0 && tom.o >= 1; },
    /** LISTENING | THINKING | SPEAKING | SLEEPING | ERROR */
    state(s) { S.e = s; },
    level(x) { S.nv = Math.max(S.nv, Math.min(1, +x || 0)); },
    frame(dt) { if (morto) return; passo(dt); G1Cor.passo(tom, S.e, S.tu > .5 && S.env > .10, dt); pinta(); },
  };
}
