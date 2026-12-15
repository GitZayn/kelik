/**
 * Realtime cursor painting (Zain, 2026-12-16): "paint a sunset"
 * opens a canvas in the chat and Kelik paints it stroke by
 * stroke with a visible brush cursor while the user watches.
 * Anything the user asks: Kelik first generates the picture
 * through the existing image route (user key / Kelik account /
 * small anonymous allowance), then the brush paints THAT
 * picture on the canvas stroke by stroke, colour region by
 * colour region, so the finished painting matches it — a cat
 * looks like a cat. Offline / no image route: honest fallback
 * to procedural scenes (sunset / landscape / sea / night /
 * flowers / abstract), said out loud, never passed off as the
 * thing asked for.
 *
 * The stroke-plan generator is plain client JS (below) so the
 * exact same code runs in the desktop app page and the web
 * agent page. The TS side only parses the command.
 */

export interface PaintCommand {
  /** What to paint, cleaned ("a sunset over the sea"). */
  prompt: string;
  scene: "sunset" | "landscape" | "sea" | "night" | "flowers" | "abstract";
  /** Colour names the user asked for, if any. */
  colours: string[];
}

const COLOUR_WORDS: Record<string, string> = {
  red: "red", lal: "red", blue: "blue", neela: "blue", neeli: "blue",
  green: "green", hara: "green", hari: "green", yellow: "yellow",
  peela: "yellow", peeli: "yellow", pink: "pink", gulabi: "pink",
  orange: "orange", narangi: "orange", purple: "purple", jamni: "purple",
  black: "black", kala: "black", white: "white", safed: "white",
  gold: "gold", golden: "gold", teal: "teal", coral: "coral",
};

export function paintSceneFor(prompt: string): PaintCommand["scene"] {
  const t = prompt.toLowerCase();
  if (/\b(sunset|sunrise|dusk|dawn|gharoob|suraj)\b/.test(t)) return "sunset";
  if (/\b(night|stars?|moon|raat|chand|taare)\b/.test(t)) return "night";
  if (/\b(sea|ocean|beach|waves?|samandar|kinara)\b/.test(t)) return "sea";
  if (/\b(flowers?|garden|roses?|phool|bagh)\b/.test(t)) return "flowers";
  if (/\b(abstract|colours?|colors?|rang|shapes?|pattern)\b/.test(t)) return "abstract";
  return "landscape";
}

/**
 * Is this chat text asking Kelik to PAINT (realtime, cursor)?
 * Returns the cleaned prompt, or null. "Open Paint", "how to
 * paint", logos/posters (image generation) and painting a real
 * room/wall are not this.
 */
export function parsePaintCommand(text: string): PaintCommand | null {
  const raw = String(text || "").trim().replace(/[.!?]+$/, "");
  if (!raw || raw.length > 300) return null;
  const t = raw
    .replace(/^(hey |hi |hello )?(kelik|kelic|kelick|kellik|ke lick)[, ]*/i, "")
    .replace(/^(please |can you |could you |would you |will you |i want you to |i need you to )/i, "")
    .trim();
  const lower = t.toLowerCase();
  if (/\b(how|why|kaise|kese|kyun|kya hota)\b/.test(lower)) return null;
  if (/^(open|launch|start|kholo)\b.*\bpaint\b/.test(lower)) return null;
  if (/\b(logo|poster|wallpaper|website|room|wall|fence|car paint)\b/.test(lower)) return null;

  let prompt: string | null = null;
  let m: RegExpExecArray | null;
  if ((m = /^(?:realtime\s+)?(?:paint|draw|sketch)\s+(?:me\s+)?(?:a\s+|an\s+|the\s+)?(.+)$/i.exec(t))) {
    prompt = m[1] as string;
  } else if ((m = /^(?:make|create)\s+(?:me\s+)?(?:a\s+|an\s+)?(?:realtime\s+)?painting\s+(?:of\s+|showing\s+|with\s+)?(.+)$/i.exec(t))) {
    prompt = m[1] as string;
  } else if ((m = /^painting\s+(?:banao|bana do|banado|banaein)\s*(.*)$/i.exec(t))) {
    prompt = (m[1] as string).trim() || "a sunset";
  } else if ((m = /^(.+?)\s+(?:ki|ka|ke)?\s*painting\s+(?:banao|bana do|banado|banaein|chahiye)$/i.exec(t))) {
    prompt = m[1] as string;
  } else if (/^(?:paint|draw)\s+(?:something|anything|kuch)$/i.test(t)
    || /^painting\s+(?:banao|bana do)$/i.test(t)) {
    prompt = "a sunset";
  }
  if (!prompt) return null;
  prompt = prompt
    .replace(/\b(realtime|real time|with your cursor|with the cursor|cursor se|cursor ke saath)\b/gi, " ")
    .replace(/\s+/g, " ").trim();
  if (!prompt || prompt.length < 3 || /^(something|anything|kuch)$/i.test(prompt)) prompt = "a sunset";
  const colours = [...new Set(
    lower.split(/[^a-z]+/).map((w) => COLOUR_WORDS[w]).filter(Boolean) as string[],
  )];
  return { prompt: prompt.slice(0, 200), scene: paintSceneFor(prompt), colours };
}

/**
 * Client JS: kelikParsePaint(text) + kelikPaintPlan(prompt)
 * returning {scene, strokes:[{c,w,a,pts:[x,y,...]}]} in a
 * 1000x625 space. Deterministic per prompt (seeded), so the
 * same ask paints the same picture; different asks differ.
 * No backticks / template placeholders — embedded in the page.
 */
export const PAINTING_CLIENT_JS = `
function kelikParsePaint(text){
  var t=String(text||"").trim().replace(/[.!?]+$/,"")
    .replace(/^(hey |hi |hello )?(kelik|kelic|kelick|kellik|ke lick)[, ]*/i,"")
    .replace(/^(please |can you |could you |would you |will you |i want you to |i need you to )/i,"").trim();
  var lower=t.toLowerCase();
  if(/\\b(how|why|kaise|kese|kyun)\\b/.test(lower))return null;
  if(/^(open|launch|start|kholo)\\b.*\\bpaint\\b/.test(lower))return null;
  if(/\\b(logo|poster|wallpaper|website|room|wall|fence)\\b/.test(lower))return null;
  var m=null,prompt=null;
  if((m=/^(?:realtime\\s+)?(?:paint|draw|sketch)\\s+(?:me\\s+)?(?:a\\s+|an\\s+|the\\s+)?(.+)$/i.exec(t)))prompt=m[1];
  else if((m=/^(?:make|create)\\s+(?:me\\s+)?(?:a\\s+|an\\s+)?(?:realtime\\s+)?painting\\s+(?:of\\s+|showing\\s+|with\\s+)?(.+)$/i.exec(t)))prompt=m[1];
  else if((m=/^painting\\s+(?:banao|bana do|banado|banaein)\\s*(.*)$/i.exec(t)))prompt=(m[1]||"").trim()||"a sunset";
  else if((m=/^(.+?)\\s+(?:ki|ka|ke)?\\s*painting\\s+(?:banao|bana do|banado|banaein|chahiye)$/i.exec(t)))prompt=m[1];
  else if(/^(?:paint|draw)\\s+(?:something|anything|kuch)$/i.test(t))prompt="a sunset";
  if(!prompt)return null;
  prompt=prompt.replace(/\\b(realtime|real time|with your cursor|with the cursor|cursor se|cursor ke saath)\\b/gi," ").replace(/\\s+/g," ").trim();
  if(!prompt||prompt.length<3||/^(something|anything|kuch)$/i.test(prompt))prompt="a sunset";
  return prompt.slice(0,200);
}
function kelikTracePlan(img){
  // Paint a generated picture stroke by stroke: coarse colour
  // blocks first, then a finer pass, run-length merged per row
  // so the brush sweeps region by region. Final canvas matches
  // the source picture (1000x625, contain-fit, full subject).
  var W=1000,H=625,strokes=[];
  var off=document.createElement("canvas");off.width=200;off.height=125;
  var octx=off.getContext("2d",{willReadFrequently:true});
  var iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height;
  // Contain-fit (never cover-crop: a square generated cat lost
  // its ears). Bars take the picture's own edge colour.
  var cs=Math.max(200/iw,125/ih);
  octx.drawImage(img,(200-iw*cs)/2,(125-ih*cs)/2,iw*cs,ih*cs);
  var corner=octx.getImageData(0,0,200,125).data,er=0,eg=0,eb=0,en=0;
  [[2,2],[197,2],[2,122],[197,122],[100,2],[100,122]].forEach(function(p){
    var i=(p[1]*200+p[0])*4;er+=corner[i];eg+=corner[i+1];eb+=corner[i+2];en++;});
  octx.fillStyle="rgb("+Math.round(er/en)+","+Math.round(eg/en)+","+Math.round(eb/en)+")";
  octx.fillRect(0,0,200,125);
  var scale=Math.min(200/iw,125/ih),dw=iw*scale,dh=ih*scale;
  octx.drawImage(img,(200-dw)/2,(125-dh)/2,dw,dh);
  var data=octx.getImageData(0,0,200,125).data;
  function cellColour(cx,cy,cell){
    var r=0,g=0,b=0,n=0;
    for(var y=cy;y<Math.min(125,cy+cell);y++)for(var x=cx;x<Math.min(200,cx+cell);x++){
      var i=(y*200+x)*4;r+=data[i];g+=data[i+1];b+=data[i+2];n++;
    }
    function q(v){return Math.max(0,Math.min(255,Math.round(v/n/14)*14))}
    return "rgb("+q(r)+","+q(g)+","+q(b)+")";
  }
  function pass(cell,alpha){
    var px=cell*5; // offscreen cell -> canvas px (200->1000)
    for(var cy=0;cy<125;cy+=cell){
      var runStart=0,runColour=cellColour(0,cy,cell);
      for(var cx=cell;cx<=200;cx+=cell){
        var c=cx<200?cellColour(cx,cy,cell):null;
        if(c!==runColour){
          var y=(cy+cell/2)*5;
          strokes.push({c:runColour,w:px+3,a:alpha,
            pts:[runStart*5-4,y,((runStart+cx)/2)*5,y+(cx-runStart>cell*2?2:-2),cx*5+4,y]});
          runStart=cx;runColour=c;
        }
      }
    }
  }
  pass(5,0.96);  // coarse: 25px blocks, picture appears
  pass(2,0.98);  // fine: 10px detail, edges and face sharpen
  return {scene:"generated",strokes:strokes};
}
function kelikPaintPlan(prompt){
  var W=1000,H=625,strokes=[];
  var seed=2166136261;for(var i=0;i<prompt.length;i++){seed^=prompt.charCodeAt(i);seed=Math.imul(seed,16777619)}
  function rnd(){seed|=0;seed=seed+0x6D2B79F5|0;var t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}
  function rr(a,b){return a+rnd()*(b-a)}
  function pick(arr){return arr[Math.floor(rnd()*arr.length)]}
  function S(c,w,a,pts){if(pts.length>=4)strokes.push({c:c,w:w,a:a,pts:pts})}
  function hexRgb(h){return[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)]}
  function mix(h1,h2,f){var a=hexRgb(h1),b=hexRgb(h2);return "rgb("+a.map(function(v,i){return Math.round(v+(b[i]-v)*f)}).join(",")+")"}
  function gradAt(stops,f){var n=stops.length-1,x=Math.max(0,Math.min(0.999,f))*n,i=Math.floor(x);return mix(stops[i],stops[i+1],x-i)}
  var COL={red:"#e23b3b",blue:"#2b6cb0",green:"#2f9e5f",yellow:"#f6c945",pink:"#f28bb4",orange:"#f07f3c",purple:"#7b4bb7",black:"#232323",white:"#ffffff",gold:"#d9a441",teal:"#1f9e96",coral:"#ff7a59"};
  var t=prompt.toLowerCase(),asked=[];
  Object.keys(COL).forEach(function(k){if(new RegExp("\\\\b"+k+"\\\\b").test(t))asked.push(COL[k])});
  if(/\\blal\\b/.test(t))asked.push(COL.red);if(/\\bneel/.test(t))asked.push(COL.blue);
  if(/\\bhara|hari\\b/.test(t))asked.push(COL.green);if(/\\bpeel/.test(t))asked.push(COL.yellow);
  if(/\\bgulabi\\b/.test(t))asked.push(COL.pink);if(/\\bnarangi\\b/.test(t))asked.push(COL.orange);
  if(/\\bjamni\\b/.test(t))asked.push(COL.purple);
  var scene="landscape";
  if(/\\b(sunset|sunrise|dusk|dawn|suraj)\\b/.test(t))scene="sunset";
  else if(/\\b(night|stars?|moon|raat|chand)\\b/.test(t))scene="night";
  else if(/\\b(sea|ocean|beach|waves?|samandar)\\b/.test(t))scene="sea";
  else if(/\\b(flowers?|garden|roses?|phool|bagh)\\b/.test(t))scene="flowers";
  else if(/\\b(abstract|colours?|colors?|rang|shapes?|pattern)\\b/.test(t))scene="abstract";
  function skyBand(y0,y1,stops,step){
    for(var y=y0;y<y1;y+=step){
      var pts=[],amp=rr(2,6),ph=rr(0,6.28);
      for(var x=-20;x<=W+20;x+=70)pts.push(x,y+Math.sin(x/160+ph)*amp+rr(-2,2));
      S(gradAt(stops,(y-y0)/Math.max(1,(y1-y0))),step+9,0.92,pts);
    }
  }
  function fillPoly(poly,c,a,step){
    var ys=poly.map(function(p){return p[1]}),y0=Math.min.apply(null,ys),y1=Math.max.apply(null,ys);
    for(var y=y0+step/2;y<y1;y+=step){
      var xs=[];
      for(var i=0;i<poly.length;i++){var p=poly[i],q=poly[(i+1)%poly.length];
        if((p[1]<=y&&q[1]>y)||(q[1]<=y&&p[1]>y))xs.push(p[0]+(y-p[1])/(q[1]-p[1])*(q[0]-p[0]));}
      xs.sort(function(u,v){return u-v});
      for(var j=0;j+1<xs.length;j+=2){
        var pts=[],x0=xs[j],x1=xs[j+1];
        for(var x=x0;x<=x1;x+=60)pts.push(x,y+rr(-2,2));
        pts.push(x1,y);
        S(c,step+5,a,pts);
      }
    }
  }
  function disc(cx,cy,r,c,a){
    for(var y=cy-r;y<=cy+r;y+=11){
      var dx=Math.sqrt(Math.max(0,r*r-(y-cy)*(y-cy)));
      S(c,15,a,[cx-dx,y+rr(-1.5,1.5),(cx-dx+cx+dx)/2,y+rr(-2,2),cx+dx,y+rr(-1.5,1.5)]);
    }
  }
  function cloud(cx,cy,s,c,a){
    disc(cx,cy,26*s,c,a);disc(cx-34*s,cy+7*s,19*s,c,a);disc(cx+36*s,cy+8*s,21*s,c,a);disc(cx+4*s,cy-13*s,18*s,c,a);
  }
  function bird(x,y,s,c){
    var pts=[];for(var i=0;i<=8;i++){var f=i/8;pts.push(x-16*s+f*16*s,y-Math.sin(f*Math.PI)*7*s)}
    S(c,3.4,0.85,pts);pts=[];
    for(var j=0;j<=8;j++){var g=j/8;pts.push(x+g*16*s,y-Math.sin(g*Math.PI)*7*s)}
    S(c,3.4,0.85,pts);
  }
  function tree(x,y,s,leaf){
    S("#6b4226",7*s,0.95,[x,y,x+rr(-4,4),y-44*s]);
    disc(x,y-72*s,34*s,leaf,0.9);disc(x-26*s,y-52*s,23*s,leaf,0.85);disc(x+27*s,y-54*s,24*s,leaf,0.85);
    for(var i=0;i<7;i++)disc(x+rr(-34,34)*s,y-rr(42,96)*s,rr(4,8)*s,mix(leaf,"#ffffff",0.25),0.7);
  }
  function waves(y0,y1,stops){
    for(var y=y0;y<y1;y+=17){
      var pts=[],ph=rr(0,6.28);
      for(var x=-20;x<=W+20;x+=55)pts.push(x,y+Math.sin(x/95+ph)*5+rr(-2,2));
      S(gradAt(stops,(y-y0)/Math.max(1,(y1-y0))),22,0.96,pts);
    }
    for(var i=0;i<46;i++){var sx=rr(30,960),sy=rr(y0+14,y1-10);
      S("#ffffff",3.2,rr(0.35,0.8),[sx,sy,sx+rr(16,44),sy+rr(-2,2)]);}
  }
  function ribbon(c,w,a){
    var p0=[rr(-60,240),rr(40,585)],p1=[rr(200,520),rr(0,625)],p2=[rr(480,820),rr(0,625)],p3=[rr(760,1060),rr(40,585)],pts=[];
    for(var i=0;i<=36;i++){var f=i/36,u=1-f;
      pts.push(u*u*u*p0[0]+3*u*u*f*p1[0]+3*u*f*f*p2[0]+f*f*f*p3[0],
               u*u*u*p0[1]+3*u*u*f*p1[1]+3*u*f*f*p2[1]+f*f*f*p3[1]);}
    S(c,w,a,pts);
  }
  if(scene==="sunset"){
    skyBand(0,405,["#3b2a6d","#8e3b7a","#e85d75","#f79d65","#f9d976"],17);
    var sunX=rr(380,620);
    disc(sunX,338,88,"#ffd97a",0.5);disc(sunX,338,66,"#ffb84d",0.97);disc(sunX,338,50,"#ffdf8e",0.97);
    cloud(rr(120,300),rr(70,150),1.15,"#f7c8d8",0.75);cloud(rr(680,880),rr(60,140),1.3,"#f2b8c6",0.7);
    cloud(rr(300,700),rr(150,220),0.9,"#e88ca0",0.6);
    fillPoly([[0,405],[170,300],[330,405]],"#4a2c5a",0.95,12);
    fillPoly([[620,405],[800,285],[1000,405]],"#3d2450",0.95,12);
    waves(400,625,["#e8734a","#b84a6e","#5a3a7a","#2e2a5e"]);
    for(var i=0;i<30;i++){var rx=sunX+rr(-90,90),ry=rr(415,600);
      S("#ffd97a",4,rr(0.4,0.9),[rx,ry,rx+rr(22,70),ry]);}
    for(var b=0;b<6;b++)bird(rr(90,910),rr(70,230),rr(0.8,1.5),"#2a1e3f");
  }else if(scene==="night"){
    skyBand(0,450,["#070b26","#101a45","#1d2a63","#2c3a7d"],17);
    for(var i=0;i<150;i++){var sx=rr(8,992),sy=rr(8,420);
      S("#ffffff",rr(2,4.4),rr(0.45,1),[sx,sy,sx+rr(2,5),sy]);}
    disc(800,118,52,"#f4ecd8",0.98);disc(824,104,46,"#141f4d",0.98);
    cloud(rr(150,350),rr(90,170),1.1,"#33427f",0.65);cloud(rr(450,650),rr(60,130),0.9,"#2a3870",0.6);
    fillPoly([[0,470],[240,345],[470,470]],"#16224d",0.97,12);
    fillPoly([[430,470],[700,320],[1000,470]],"#101a3d",0.97,12);
    skyBand(465,625,["#0d1738","#0a122c"],16);
    var hx=rr(300,560);
    fillPoly([[hx,545],[hx+120,545],[hx+120,462],[hx,462]],"#1c2a57",0.98,11);
    fillPoly([[hx-16,464],[hx+60,408],[hx+136,464]],"#0d1738",0.98,11);
    S("#ffd97a",17,0.98,[hx+24,492,hx+44,492]);S("#ffd97a",17,0.98,[hx+76,492,hx+96,492]);
    S("#0a122c",24,0.98,[hx+52,545,hx+52,500]);
    tree(150,560,1.15,"#12264a");tree(880,565,1.3,"#0f2142");tree(700,575,0.9,"#12264a");
  }else if(scene==="sea"){
    skyBand(0,300,["#7ec8e3","#a8dcf0","#d8f2f7","#fdf3d8"],16);
    var seaSun=rr(720,860);disc(seaSun,105,50,"#ffd94d",0.95);disc(seaSun,105,38,"#ffe98a",0.95);
    cloud(rr(130,320),rr(70,140),1.2,"#ffffff",0.92);cloud(rr(430,640),rr(50,110),0.95,"#ffffff",0.88);
    waves(295,520,["#3fa7c4","#2b8ab0","#1f6f9e","#185a8a"]);
    skyBand(515,625,["#f7e3ae","#eed49a"],15);
    for(var i=0;i<26;i++){var fx=rr(20,980),fy=rr(535,612);
      S(pick(["#e8cf8f","#ffffff","#f2b8c6"]),3.4,0.8,[fx,fy,fx+rr(10,30),fy]);}
    var px=rr(90,200);
    S("#7a5230",9,0.97,[px,585,px+26,452]);
    for(var f=0;f<7;f++){var ang=-2.7+f*0.42,pts=[];
      for(var j=0;j<=10;j++){var d=j/10;pts.push(px+26+Math.cos(ang)*d*118,452+Math.sin(ang)*d*70+d*d*58);}
      S("#2f9e5f",6,0.92,pts);}
    for(var b=0;b<5;b++)bird(rr(90,700),rr(60,190),rr(0.8,1.4),"#33566e");
  }else if(scene==="flowers"){
    skyBand(0,330,["#8fd0f2","#c4eaf7","#fdf6da"],16);
    disc(850,92,46,"#ffd94d",0.95);
    cloud(rr(140,340),rr(70,140),1.15,"#ffffff",0.92);cloud(rr(480,660),rr(55,115),0.9,"#ffffff",0.88);
    fillPoly([[0,625],[0,420],[330,355],[700,400],[1000,360],[1000,625]],"#5dbb6a",0.95,13);
    fillPoly([[0,625],[0,500],[420,440],[1000,490],[1000,625]],"#3f9e52",0.92,13);
    tree(120,470,1.25,"#2f8f4e");tree(895,465,1.1,"#35985a");
    var petal=asked.length?asked:["#e23b3b","#f28bb4","#f6c945","#7b4bb7","#ffffff","#f07f3c"];
    for(var i=0;i<64;i++){
      var fx=rr(25,975),fy=rr(445,612),s=rr(0.6,1.35),pc=pick(petal);
      S("#2e7d46",3.4,0.9,[fx,fy+26*s,fx+rr(-4,4),fy]);
      for(var p=0;p<5;p++){var a=p/5*6.283;
        disc(fx+Math.cos(a)*9*s,fy+Math.sin(a)*9*s,7.5*s,pc,0.95);}
      disc(fx,fy,5.5*s,"#ffd94d",0.98);
    }
    for(var b=0;b<4;b++)bird(rr(120,760),rr(70,200),rr(0.8,1.3),"#33566e");
  }else if(scene==="abstract"){
    skyBand(0,625,["#fdf6ec","#fdeedd","#fbe3d3"],22);
    var pal=asked.length>=2?asked:["#ff7a59","#17352b","#f6c945","#2b6cb0","#f28bb4","#1f9e96"];
    for(var i=0;i<26;i++)ribbon(pick(pal),rr(13,42),rr(0.35,0.75));
    for(var j=0;j<16;j++)disc(rr(40,960),rr(40,585),rr(9,34),pick(pal),rr(0.5,0.9));
    for(var k=0;k<22;k++){var sx=rr(20,960),sy=rr(20,600);
      S(pick(pal),4,0.85,[sx,sy,sx+rr(18,60),sy+rr(-16,16)]);}
  }else{
    skyBand(0,360,["#6db9e8","#a5d8f5","#dff3fb","#fdf6da"],16);
    var daySun=rr(120,240);disc(daySun,98,48,"#ffd94d",0.95);disc(daySun,98,36,"#ffe98a",0.95);
    cloud(rr(380,580),rr(70,140),1.2,"#ffffff",0.92);cloud(rr(700,880),rr(55,120),1.0,"#ffffff",0.9);
    fillPoly([[0,410],[230,205],[470,410]],"#5b7fa6",0.96,12);
    fillPoly([[185,248],[230,205],[278,250],[248,238],[228,256],[205,240]],"#ffffff",0.97,9);
    fillPoly([[390,410],[650,175],[920,410]],"#4a6f96",0.96,12);
    fillPoly([[598,222],[650,175],[706,224],[672,210],[648,232],[622,214]],"#ffffff",0.97,9);
    fillPoly([[0,625],[0,430],[360,375],[720,425],[1000,385],[1000,625]],"#63b96f",0.95,13);
    fillPoly([[0,625],[0,520],[460,465],[1000,515],[1000,625]],"#41975a",0.92,13);
    var river=[];for(var i=0;i<=20;i++){var f=i/20;
      river.push(520+Math.sin(f*5.2)*95*(0.35+f),400+f*225);}
    S("#7ec8e3",34,0.9,river);S("#bdeaf7",15,0.85,river);
    tree(140,520,1.3,"#2f8f4e");tree(255,555,1.0,"#35985a");tree(830,525,1.35,"#2f8f4e");
    tree(925,565,1.0,"#3aa55f");tree(690,560,0.85,"#35985a");
    if(/\\b(house|home|cottage|ghar)\\b/.test(t)){
      var hx=rr(300,430);
      fillPoly([[hx,540],[hx+118,540],[hx+118,462],[hx,462]],"#fdf3e0",0.98,11);
      fillPoly([[hx-15,464],[hx+59,406],[hx+133,464]],"#c2503c",0.98,11);
      S("#7a5230",25,0.98,[hx+59,540,hx+59,496]);
      S("#8fd0f2",16,0.98,[hx+20,490,hx+40,490]);S("#8fd0f2",16,0.98,[hx+80,490,hx+100,490]);
    }
    var petal=asked.length?asked:["#e23b3b","#f28bb4","#f6c945","#ffffff"];
    for(var n=0;n<40;n++){var fx=rr(25,975),fy=rr(490,612);
      disc(fx,fy,rr(4,8),pick(petal),0.95);}
    for(var b=0;b<5;b++)bird(rr(300,920),rr(60,210),rr(0.8,1.4),"#33566e");
  }
  return {scene:scene,strokes:strokes};
}
`;
