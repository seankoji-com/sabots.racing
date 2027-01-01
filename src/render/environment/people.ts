import { BufferGeometry, Color, Float32BufferAttribute, SphereGeometry, BoxGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import poses from "./people.json";

// Blender bakes the same dressed rig as the racing sailors. Decode each
// pose once. The fleet shares the assembled geometry across all berths.
const models = new Map<string, BufferGeometry>();
export function person(pose:keyof typeof poses, variant:number) {
  const id=pose+variant;
  const existing=models.get(id);
  if (existing) return existing.clone();
  const bytes=Uint8Array.from(atob(poses[pose]), c=>c.charCodeAt(0));
  const view=new DataView(bytes.buffer);
  const vertexCount=view.getUint16(0,true);
  const uv=[], positions=[], normals=[], colours=[], indices=[];
  const jacket=new Color([0xef492d,0x13bbac,0xffbf1a][variant]);
  const hat=new Color([0xfff3d8,0xed5537,0x1d3954][variant]);
  const sleeves=new Color([0x173757,0xf1ead4,0x157b91][variant]);
  const c=new Color();
  let j=2;
  for(let i=0;i<vertexCount;i++,j+=17) {
    for(let k=0;k<3;k++){
      positions.push(view.getInt16(j+2*k,true)/1000);
      normals.push(view.getInt8(j+6+k)/127);
    }
    uv.push(view.getUint16(j+13,true)/65535,view.getUint16(j+15,true)/65535);
    const [r,g,b,key]=bytes.subarray(j+9,j+13);
    const fabric=key===249 || key===243 ? jacket : key===237 ? hat : key===231 || key===225 ? sleeves : null;
    if(fabric) c.copy(fabric).multiplyScalar(Math.min(1,Math.max(r,g,b)/185));
    else {
      c.setHex((r<<16)|(g<<8)|b);
      if(key===255 && r>g && g>b) c.multiplyScalar([.44,1,.73][variant]);
    }
    colours.push(c.r,c.g,c.b);
  }
  for(;j<bytes.length;j+=2) indices.push(view.getUint16(j,true));
  const mesh=new BufferGeometry();
  mesh.setAttribute("position",new Float32BufferAttribute(positions,3));
  mesh.setAttribute("normal",new Float32BufferAttribute(normals,3));
  mesh.setAttribute("color",new Float32BufferAttribute(colours,3));
  mesh.setAttribute("uv",new Float32BufferAttribute(uv,2));
  mesh.setIndex(indices);
  // Wraparound sunglasses keep the face readable at sailing distance.
  const parts=[mesh];
  const y=pose==="angler" ? 1.532 : 1.555;
  for(const s of [-1,1]){
    parts.push(new SphereGeometry(1,8,4).scale(.043,.027,.011)
      .rotateY(.32*s).translate(s*.043,y,.176));
    parts.push(new BoxGeometry(.009,.009,.104).translate(s*.082,y+.005,.112));
  }
  parts.push(new BoxGeometry(.036,.007,.008).translate(0,y+.006,.19));
  for(const part of parts.slice(1)) {
    const colors=[];
    for(let i=0;i<part.attributes.position.count;i++){
      const t=part.attributes.position.getY(i)>y+.01 ? 1 : .18;
      colors.push(.025*t,.12*t,.17*t);
      part.attributes.uv.setXY(i,-1,-1);
    }
    part.setAttribute("color",new Float32BufferAttribute(colors,3));
  }
  const figure=mergeGeometries(parts);
  models.set(id,figure);
  return figure.clone();
}
