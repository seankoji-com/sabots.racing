import { BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, TubeGeometry, Vector3 } from "three";

// Cross sections run towards the nose. Forward, centre height, half width,
// half height and optional lateral offset are given in metres.
export function loft(rows:number[][], sides=16) {
  const points:number[]=[], index:number[]=[];
  rows.forEach(([z,y,w,h,x=0],row)=>{
    for(let i=0;i<sides;i++){
      const a=i*2*Math.PI/sides;
      points.push(x+w*Math.cos(a),y+h*Math.sin(a),-z);
      const j=row*sides+i, k=row*sides+(i+1)%sides;
      if(row) index.push(j-sides,j,k-sides,k-sides,j,k);
    }
  });
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(points,3));
  g.setIndex(index);
  g.computeVertexNormals();
  g.setAttribute("uv",new Float32BufferAttribute(new Float32Array(points.length/3*2),2));
  return g;
}

export function curve(radius:number, points:number[][], segments=6) {
  const path=new CatmullRomCurve3(points.map(([x,y,z])=>new Vector3(x,y,-z)));
  return new TubeGeometry(path,segments,radius,4,false);
}
