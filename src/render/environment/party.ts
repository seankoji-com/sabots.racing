import { Float32BufferAttribute, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { person } from "./people";
import { MeshBuilder } from "./build";
import type { Point } from "../../sim/math";

const p = (x:number,y:number,z:number) => new Vector3(x,y,z);
const ink = 0x152234, white = 0xfff6e1;

// A single vertex-coloured mesh per group, with the origin at deck height.
export function deckParty(compact = false, textured = false) {
  const b = new MeshBuilder();
  const figures=[];
  for (let i=0;i<3;i++) {
    if (compact && i===1) continue;
    const h=[1,.93,1.04][i];
    const x=(i-1)*(compact ? .32 : .46);
    const z=compact ? 0 : i===1 ? .43 : -.31;
    const yaw=compact ? (1-i)*.37 : i===1 ? Math.PI : i===0 ? .52 : -.55;
    const guest=person(i===1 ? "cheer" : "wave",i);
    if (i===0) {
      guest.scale(-1,1,1);
      const faces=guest.index!.array;
      for(let j=0;j<faces.length;j+=3) [faces[j],faces[j+1]]=[faces[j+1],faces[j]];
    }
    guest.scale(h,h,h).rotateY(yaw).translate(x,0,z);
    const motion=[];
    for(let j=0;j<guest.attributes.position.count;j++){
      const u=guest.attributes.uv.getX(j), v=guest.attributes.uv.getY(j);
      // Integer U selects the dancer. The remaining UVs select a quarter
      // of the kit atlas. Bottom right is plain white for gear.
      if(u<0) motion.push(i+.75,.25);
      else {
        motion.push(i+((i%2)+u)*.5,((i<2?1:0)+v)*.5);
        if(textured) guest.attributes.color.setXYZ(j,1,1,1);
      }
    }
    guest.setAttribute("uv",new Float32BufferAttribute(motion,2));
    figures.push(guest);
    if(i!==1){
      const cup=p(i===0?.118:-.118,1.207,.321).multiplyScalar(h)
        .applyAxisAngle(p(0,1,0),yaw).add(p(x,0,z));
      b.cylinder(cup,.039,.127,0x278ac0,10,.046,white);
      b.cylinder(cup.add(p(0,.113,0)),.047,.012,white,10);
    }
  }
  // Portable stereo by the stern rail.
  const sx = compact ? 0 : -.41, sz = compact ? .12 : .39;
  b.box(p(sx,.17,sz),p(.38,.34,.22),0,ink);
  for(const x of [sx-.10,sx+.10]) {
    b.bar(p(x,.18,sz+.10),p(x,.18,sz+.125),.143,0x455973);
    b.bar(p(x,.18,sz+.125),p(x,.18,sz+.133),.088,0x11141c);
  }
  const props=b.build();
  props.deleteAttribute("tint");
  const motion=[];
  for(let j=0;j<props.attributes.position.count;j++){
    motion.push(props.attributes.position.getX(j)>0 ? 2.75 : .75,.25);
  }
  props.setAttribute("uv",new Float32BufferAttribute(motion,2));
  props.setIndex(Array.from({length:props.attributes.position.count},(_,i)=>i));
  return new Mesh(mergeGeometries([...figures,props]),new MeshLambertMaterial({vertexColors:true}));
}

// All the visible parties in a fleet share one draw. Keep sound positions
// independent of frustum culling so looking away never cuts the music.
export function partyFleet(capacity:number, compact = false) {
  const model=deckParty(compact);
  const mesh=new InstancedMesh(model.geometry,model.material,Math.ceil(capacity/10)+1);
  mesh.name="Deck parties";
  mesh.frustumCulled=false;
  mesh.count=0;
  const local=new Matrix4();
  const sources:Point[]=[];
  let count=0;
  return {
    mesh,sources,
    begin(){mesh.count=0; count=0;},
    hear(x:number,z:number){
      const at=sources[count++] ??= {x,z};
      at.x=x; at.z=z;
    },
    draw(hull:Matrix4,y:number,z:number,scale:number,time:number){
      local.makeScale(scale,scale*(1+.028*Math.sin(time*4*Math.PI)),scale);
      local.setPosition(0,y,z);
      mesh.setMatrixAt(mesh.count++,local.premultiply(hull));
    },
    end(){
      sources.length=count;
      mesh.visible=mesh.count>0;
      if(mesh.visible) mesh.instanceMatrix.needsUpdate=true;
    },
  };
}
