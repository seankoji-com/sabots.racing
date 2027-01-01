import { BufferGeometry, Color, Float32BufferAttribute, Mesh, MeshStandardMaterial, SphereGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { loft, curve } from "./nature";
import { SHOULDER, WING } from "../../src/render/silver-gull";

// Use the flock's existing wing joints. The bill points along Three's -Z.
// The body is rigid (joint zero), with paired movable ribs on either side.
export function flyer(species:"pelican"|"tern"|"osprey"|"catch"|"flying-fox", ribs: readonly {out:number}[]) {
  const bat = species==="flying-fox", pelican = species==="pelican";
  const osprey=species==="osprey" || species==="catch";
  const ivory=0xfff9ed, ink=0x182130, charcoal=0x332a2b;
  const parts:BufferGeometry[]=[];
  function plumage(g:BufferGeometry, colour:number) {
    const c=new Color(colour), n=g.attributes.position.count;
    const rgb=new Float32Array(n*3);
    for(let i=0;i<n;i++) c.toArray(rgb,i*3);
    g.setAttribute("color",new Float32BufferAttribute(rgb,3));
    g.setAttribute("uv",new Float32BufferAttribute(new Float32Array(n*2),2));
    parts.push(g);
  }
  function oval(x:number,y:number,z:number,w:number,h:number,l:number,c:number,yaw=0,pitch=0) {
    plumage(new SphereGeometry(1,9,6).scale(w,h,l).rotateY(yaw).rotateX(pitch).translate(x,y,-z),c);
  }
  // Surface sections in millimetres, running from tail towards bill.
  function shape(c:number, rings:number[][], sides=16) {
    const g=loft(rings.map(r=>r.map(v=>v*.001)),sides);
    plumage(g,c);
    return g;
  }
  if (bat) {
    shape(charcoal,[[-190,-36,2,2],[-140,-27,42,48],[-57,-28,69,79],[44,-20,76,79],[110,-8,43,48],[130,0,1,1]]);
    oval(0,.006,.085,.077,.068,.075,0xad5425);
    shape(0x63544b,[[60,0,63,62],[113,9,65,61],[170,5,46,41],[213,3,25,20],[228,0,3,3]]);
    oval(0,.009,.223,.022,.014,.011,ink);
    for(const s of [-1,1]) {
      oval(s*.041,.028,.175,.012,.013,.011,ink);
      oval(s*.047,.033,.183,.003,.003,.003,ivory);
      oval(s*.044,.068,.132,.017,.04,.014,ink);
      oval(s*.047,.067,.144,.012,.031,.011,0x955e4d);
      oval(s*.024,-.03,-.163,.013,.015,.062,ink,-s*.33);
    }
  } else if (osprey) {
    const body=shape(ivory,[[-241,14,1,1],[-170,19,53,34],[-90,14,75,64],[5,2,89,94],[80,3,82,89],[129,27,64,64],[159,55,60,67],[193,61,58,61],[224,58,41,46],[245,52,19,25],[250,47,1,1]],24);
    const {position,color}=body.attributes;
    for(let i=0;i<position.count;i++){
      const y=position.getY(i), z=-position.getZ(i);
      if(z<.122 && y>.014+z*.23) {
        const brown=new Color(i%3===0 ? 0x715747 : 0x49372d);
        color.setXYZ(i,brown.r,brown.g,brown.b);
      }
    }
    for(let j=-4;j<=4;j++) {
      const x=19*j;
      shape(j%2 ? 0x584739 : 0x786252,[[-347+j*j,15,2,1,x*1.4],[-328+j*j,16,18,5,x*1.38],[-262,16,16,6,x],[-150,23,10,9,x*.48]],8);
    }
    shape(ink,[[219,55,29,23],[251,55,24,21],[268,53,18,17],[282,40,12,18],[286,25,4,9],[287,19,1,2]]);
    for(const s of [-1,1]) {
      shape(charcoal,[[77,35,3,3,s*77],[122,48,9,19,s*61],[171,64,7,15,s*59],[204,67,9,13,s*52],[230,61,3,4,s*32]],8);
      oval(s*.054,.068,.21,.01,.011,.011,0xf9ba29);
      oval(s*.061,.069,.212,.005,.007,.006,ink);
      oval(s*.065,.072,.215,.002,.002,.002,ivory);
      oval(s*.042,-.083,-.015,.026,.059,.035,ivory);
      oval(s*.035,-.139,.011,.011,.06,.014,0xa0afb5,0,-.51);
      for(const toe of [-1,0,1]){
        const x=s*.034+toe*.011;
        plumage(curve(.005,[[s*.032,-.17,.038],[x,-.179,.052+toe*.024],[x*.89,-.195,.061+toe*.025],[x*.73,-.209,.052+toe*.025]],5),ink);
      }
    }
    if(species==="catch") {
      const fish=shape(0xd8edf0,[[-155,-206,1,1],[-96,-204,8,11],[-22,-202,22,31],[64,-204,34,47],[127,-201,27,36],[158,-198,19,24],[190,-202,1,1]]);
      const {position,color}=fish.attributes;
      for(let i=0;i<position.count;i++) {
        const y=position.getY(i);
        if(y>-.206) color.setXYZ(i,.043,.15,.19);
        else if(y>-.216) color.setXYZ(i,.34,.63,.69);
      }
      for(const s of [-1,1]) {
        oval(0,-.202+s*.024,-.142,.008,.018,.055,0x527788,0,-s*.58);
        oval(s*.021,-.195,.144,.007,.008,.009,ink);
      }
    }
  } else if (pelican) {
    shape(ivory,[[-310,18,1,1],[-240,12,54,33],[-120,-8,89,69],[24,-14,103,103],[133,-13,89,92],[183,-3,59,53],[211,13,1,1]]);
    oval(0,.006,-.18,.086,.039,.127,ink);
    oval(0,.034,.122,.058,.063,.123,ivory,0,.65);
    oval(0,.116,.185,.057,.057,.071,ivory);
    shape(0xe99184,[[191,87,10,8],[242,74,38,33],[294,54,46,48],[361,66,48,34],[458,94,24,9],[490,99,1,1]]);
    oval(0,.111,.34,.041,.014,.15,0xf7c69b,0,-.099);
    for(const s of [-1,1]) {
      oval(s*.05,.128,.205,.011,.014,.014,0xf3ce48);
      oval(s*.059,.13,.205,.006,.007,.008,ink);
      oval(s*.036,-.075,-.208,.022,.009,.069,0x465162);
    }
  } else {
    shape(ivory,[[-220,14,1,1],[-145,9,31,24],[-50,3,48,47],[42,-6,56,65],[110,5,43,52],[155,24,44,47],[180,28,44,42],[215,29,30,27],[234,24,1,1]]);
    oval(0,.059,.159,.047,.029,.092,ink,0,-.12);
    shape(0xffb718,[[199,24,19,15],[237,22,16,14],[305,17,9,8],[357,10,1,1]],10);
    for(const s of [-1,1]) {
      oval(s*.042,.035,.2,.008,.009,.01,ink);
      shape(ivory,[[-339,9,1,1,s*93],[-250,7,18,5,s*51],[-174,9,27,8,s*18],[-105,2,6,2,s*10]],8);
    }
  }
  for(const side of [-1,1]) {
    const coords:number[]=[],rgb:number[]=[],uv:number[]=[],idx:number[]=[];
    const section=[[0,0],[.09,.049],[.29,.069],[.51,.055],[.56,.035],[.79,.029],[1,0],[.68,-.004],[.12,-.022]];
    ribs.forEach(({out:u},j)=>{
      const fingers=Math.abs(Math.sin(Math.PI*4*u));
      const front=bat ? .072+.149*Math.sin(Math.PI*u)-.17*u*u :
        osprey ? .125+.06*Math.sin(u*5)-.08*u : pelican ? .132-.105*u**4 : .09+.092*Math.sin(Math.PI*u)-.233*u**3;
      const chord=bat ? (.238+.103*Math.sin(Math.PI*u)-.065*fingers)*(1-u**3)+.008 :
        osprey ? .24-.084*u-.15*u**8+.026*Math.sin(51*u)*u**5 : pelican ? .28-.095*u-.161*u**9+.041*Math.sin(43*u)*u**5 : .186*(1-u**2)+.006;
      for (const [along,h] of section) {
        // Adjacent ribs alternate between the shaft and the scalloped
        // edge. Leave a deeper gap between the separated primary tips.
        const tip=(osprey || pelican) && u>.65;
        const notch=bat ? 0 : (j%2)*(tip ? .24 : .055)*along**4;
        const camber=bat ? (j%7===0 ? .005 : -.003) : j%2 ? -.002*along : .002*along;
        coords.push(side*(SHOULDER+u*(WING-SHOULDER)),h*chord+camber,(along-notch)*chord-front);
        const tint=bat ? (fingers<.24 || along===0 ? 0x211e24 : 0x513b3b) :
          osprey ? (u>.78 || along>.61 || Math.abs(u-.5)<.09 ? charcoal : ivory) : pelican ? (u>.53 || along>.53 ? ink : ivory) :
          u>.81 ? 0x535661 : along>.8 ? ivory : 0xbfc9d2;
        const paint=new Color(tint);
        if (along>.51 || bat) paint.multiplyScalar(j%2 ? .68 : 1.16);
        if(osprey && along>.55 && along<.8) paint.lerp(new Color(0x937c68),.44);
        rgb.push(...paint.toArray());
        uv.push(side*(j+1),front-.28*chord);
      }
      const n=section.length;
      if(j) for(let k=0;k<n;k++) {
        const a=(j-1)*n+k,b=(j-1)*n+(k+1)%n;
        if(side>0) idx.push(a,b,a+n,b,b+n,a+n);
        else idx.push(a,a+n,b,b,a+n,b+n);
      }
    });
    const wing=new BufferGeometry();
    wing.setAttribute("position",new Float32BufferAttribute(coords,3));
    wing.setAttribute("color",new Float32BufferAttribute(rgb,3));
    wing.setAttribute("uv",new Float32BufferAttribute(uv,2));
    wing.setIndex(idx);
    wing.computeVertexNormals();
    // Normals are computed before packing positions relative to the rib.
    const p=wing.attributes.position;
    for(let i=0;i<p.count;i++) p.setXYZ(i,0,p.getY(i),p.getZ(i)+uv[2*i+1]);
    parts.push(wing);
  }
  return new Mesh(mergeGeometries(parts),new MeshStandardMaterial({vertexColors:true,roughness:.93}));
}
