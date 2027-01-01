import { BufferGeometry, Color, Float32BufferAttribute, Mesh, MeshStandardMaterial, SphereGeometry } from "three";
import { loft, curve } from "./nature";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Bake each animal into one indexed, vertex-painted mesh. Nose points north (-Z).
export function mammal(species: "dolphin" | "fur-seal" | "humpback") {
  const dolphin = species === "dolphin", whale = species === "humpback";
  const parts: BufferGeometry[] = [];
  function coat(g: BufferGeometry, back: number, belly = back) {
    const colours: number[] = [], n = g.attributes.normal;
    for (let i=0; i<n.count; i++) {
      const c = new Color(back).lerp(new Color(belly), Math.max(0,Math.min(1,.22-n.getY(i)*.92)));
      colours.push(c.r,c.g,c.b);
    }
    g.setAttribute("color",new Float32BufferAttribute(colours,3));
    parts.push(g);
  }
  function oval(colour:number,x:number,y:number,z:number,w:number,h:number,l:number,roll=0,yaw=0,pitch=0) {
    const g = new SphereGeometry(1,8,5).scale(w,h,l);
    g.rotateZ(roll).rotateY(yaw).rotateX(pitch).translate(x,y,-z);
    coat(g,colour);
  }
  // Cross sections from tail to rostrum or muzzle, in metres.
  const rings = whale ? [
    [-6.3,0,.05,.03],[-5.7,0,.29,.35],[-4.8,.05,.38,.51],[-3,.13,.68,.84],
    [-2,.19,.88,1.04],[-1,.12,1.15,1.23],[.5,0,1.36,1.37],[2,0,1.37,1.28],
    [3.3,.06,1.21,1.09],[4.5,.13,.95,.79],[5.4,.15,.53,.43],[5.8,.18,.03,.03],
  ] : dolphin ? [
    [-1.22,-.09,.01,.01],[-1.08,-.09,.052,.08],[-.82,-.065,.078,.108],
    [-.5,-.025,.128,.15],[-.18,.008,.195,.207],[.2,0,.226,.243],
    [.52,0,.205,.212],[.71,.016,.168,.185],[.83,.012,.13,.134],
    [.89,-.038,.097,.067],[1.08,-.046,.063,.045],[1.13,-.045,.005,.005],
  ] : [
    [-.77,-.16,.035,.04],[-.59,-.09,.12,.106],[-.26,-.048,.19,.18],
    [.03,-.015,.21,.2],[.22,.023,.18,.179],[.31,.101,.134,.157],
    [.39,.19,.126,.15],[.46,.242,.141,.132],[.57,.239,.119,.119],
    [.64,.218,.086,.073],[.75,.231,.051,.049],[.79,.248,.013,.012],
  ];
  const body=loft(rings,24);
  // A spanwise loft for a swept foil with a rounded leading edge.
  function foil(s:number, colour:number, stations:number[][]) {
    const g=loft(stations.map(([x,y,z,w,h])=>[x,y,w,h,-s*z]),10);
    g.rotateY(-s*Math.PI/2);
    coat(g,colour);
  }
  coat(body,whale ? 0x202c36 : dolphin ? 0x344f68 : 0x392d26,
    whale ? 0xb1c3c7 : dolphin ? 0xe2eded : 0xa98763);
  if (whale) {
    oval(0x26323a,0,1.15,-2.15,.13,.36,.43,0,0,.47);
    for (const s of [-1,1]) {
      // Broad swept, notched flukes and long pale pectorals.
      foil(s,0x1e303b,[[0,0,-5.86,.29,.081],[.44,0,-6.02,.62,.14],[1.26,.04,-6.16,.47,.114],[2,.12,-6.45,.35,.072],[2.41,.21,-6.76,.17,.04],[2.56,.27,-6.98,.01,.006]]);
      foil(s,0xe6e9df,[[.89,-.46,1.95,.47,.21],[1.46,-.62,1.42,.56,.203],[1.97,-.85,.97,.42,.16],[2.55,-1.05,.28,.43,.14],[3.04,-1.28,-.41,.34,.09],[3.39,-1.53,-1.14,.16,.05],[3.45,-1.68,-1.45,.01,.01]]);
      oval(0x111820,s*1.21,.038,3.28,.056,.062,.101);
      for(let i=0;i<7;i++){
        const t=i/7;
        oval(0x526371,s*(.24+.51*t),.55+.21*t,5.35-t*.99,.064,.048,.079);
      }
      coat(curve(.023,[[s*1.22,.03,3.24],[s*.97,.012,4.5],[s*.51,.05,5.4],[0,.145,5.79]],9),0x101820);
      for(let i=1;i<=4;i++){
        const t=i*.17;
        coat(curve(.018,[[s*1.36*t,-1.37*Math.sqrt(1-t*t),.5],[s*1.37*t,-1.28*Math.sqrt(1-t*t),2],[s*1.21*t,.06-1.09*Math.sqrt(1-t*t),3.3],[s*.95*t,.13-.79*Math.sqrt(1-t*t),4.5]],6),0x526673);
      }
    }
  } else if (dolphin) {
    // Swept dorsal with a concave trailing edge.
    const fin = new SphereGeometry(1,16,12);
    const p = fin.attributes.position;
    for (let i=0;i<p.count;i++) {
      const t=(p.getY(i)+1)*.5;
      p.setXYZ(i,p.getX(i)*.046*(1-t),.135+.37*t,.12+.24*t*t+p.getZ(i)*.24*(1-t));
    }
    fin.computeVertexNormals();
    coat(fin,0x344f68);
    for (const s of [-1,1]) {
      foil(s,0x36536b,[[0,-.086,-1.116,.057,.02],[.092,-.09,-1.118,.108,.03],[.241,-.072,-1.156,.083,.022],[.36,-.052,-1.233,.047,.014],[.433,-.041,-1.321,.002,.002]]);
      foil(s,0x385568,[[.134,-.1,.415,.082,.041],[.229,-.152,.337,.087,.03],[.338,-.198,.231,.058,.022],[.394,-.237,.092,.026,.011],[.402,-.25,.035,.002,.002]]);
      coat(curve(.005,[[s*.135,-.038,.8],[s*.098,-.056,.89],[s*.063,-.059,1.08],[0,-.053,1.128]]),0x162832);
      oval(0xe3f3fa,s*.18,.025,.733,.006,.005,.004);
      oval(0x081825,s*.164,.018,.725,.021,.021,.03);
    }
  } else {
    // Long-nosed fur seal. Small pinnae, tapered muzzle and two hind flippers.
    for (const s of [-1,1]) {
      oval(0x44362c,s*.122,.26,.415,.026,.034,.045);
      oval(0x100e0c,s*.098,.273,.604,.022,.024,.024);
      oval(0xfff5cc,s*.11,.28,.621,.005,.005,.005);
      oval(0xb49b77,s*.036,.212,.698,.05,.05,.068);
      foil(s,0x312b29,[[.113,-.076,.151,.086,.047],[.204,-.095,.117,.103,.046],[.286,-.13,.004,.081,.035],[.344,-.178,-.176,.054,.021],[.363,-.192,-.256,.002,.004]]);
      for(let i=0;i<5;i++) coat(curve(.0018,[[s*.063,.21+i*.006,.722],[s*.104,.195+i*.012,.752],[s*(.158+i*.009),.15+i*.024,.729]],4),0xf5d5b2);
      coat(curve(.004,[[0,.243,.78],[s*.045,.19,.753],[s*.082,.177,.685]]),0x291912);
      oval(0x312b29,s*.079,-.146,-.804,.068,.03,.189,0,-s*.34);
    }
    oval(0x191614,0,.251,.77,.046,.031,.022);
  }
  return new Mesh(mergeGeometries(parts),new MeshStandardMaterial({vertexColors:true,roughness:.27}));
}
