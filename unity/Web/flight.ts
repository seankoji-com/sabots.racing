import type { GullPose } from "../../src/render/gulls";
import type { SurfaceImpact } from "../../src/render/water";

type Boat = { x:number; z:number; heading:number; speed:number };
type Height = (x:number,z:number,t:number)=>number;
const ramp = (x:number) => Math.max(0,Math.min(1,x));

// Two silver gulls keep circling. At last light the remaining four
// renderers carry a loose fly-out instead of the pelican and terns.
export const flyOut = (light:number) => light >= .84;
export const flockFade = (light:number) => ramp(Math.abs(light-.84)/.07);

export class Flight {
  private readonly routes = Array.from({length:4},()=>({cycle:-1,x:0,z:0,heading:0}));
  private cycle = -1;
  private east = 0;
  private north = 0;
  private x = 0;
  private z = 0;
  private clear = false;
  private readonly ring:SurfaceImpact = {x:0,z:0,strength:0,radius:0,spray:0};
  fishing: "tern" | "osprey" | "catch" = "tern";
  fold = 0;
  pitch = 0;
  opacity = 1;

  reset() {
    this.cycle = -1;
    this.clear = false;
    for (const route of this.routes) route.cycle=-1;
  }

  place(p:GullPose, index:number, time:number, light:number, boats:readonly Boat[],
    water:(x:number,z:number)=>boolean, height:Height, hits:SurfaceImpact[]) {
    this.fishing = "tern";
    this.fold = 0;
    this.pitch = 0;
    this.opacity = 1;
    if (index < 2) return;
    this.opacity = flockFade(light);
    const boat = boats[0];
    if (flyOut(light)) {
      // Stagger the crossings and fade only at the distant ends of the pass.
      const j=index-2, age=time+3.4-j*.63, phase=age%14;
      const route=this.routes[j], cycle=Math.floor(age/14);
      if (route.cycle!==cycle) {
        route.cycle=cycle;
        route.x=boat.x;
        route.z=boat.z;
        route.heading=boat.heading;
      }
      const h=route.heading*Math.PI/180, dx=Math.sin(h), dz=Math.cos(h);
      const along=14+3.1*j+1.5*Math.sin(.41*time+j), across=(phase-7)*6.8;
      p.x=route.x+along*dx+across*dz;
      p.z=route.z+along*dz-across*dx;
      p.y=5.55+j*.53+.44*Math.sin(1.2*time+j*2.1);
      p.heading=route.heading+90;
      p.bank=.15*Math.sin(1.7*time+j);
      p.flap=.14+.81*Math.sin(time*19+j*3.7);
      p.recovery=.85*Math.cos(time*19+j*3.7);
      this.opacity*=ramp(Math.min(phase,14-phase)/1.6);
      return;
    }
    if (index===2) {
      const stroke=ramp(2.1*Math.sin(.81*time)-.82);
      p.y-=.62;
      p.flap=.08+.54*stroke*Math.sin(9.2*time);
      p.recovery=.62*stroke*Math.cos(9.2*time);
      return;
    }
    if (index!==5) {
      p.flap=.08+.52*Math.sin(24*time+index);
      p.recovery=.73*Math.cos(24*time+index);
      return;
    }

    // Fix the strike point in the river at the start of each pass. The
    // player can turn away without dragging the splash along behind.
    const cycle=Math.floor(time/19), age=time-cycle*19;
    if (cycle!==this.cycle) {
      this.cycle=cycle;
      const h=boat.heading*Math.PI/180, side=cycle%2 ? -1 : 1;
      const ahead=9+Math.max(0,boat.speed)*4;
      this.east=side*Math.cos(h);
      this.north=-side*Math.sin(h);
      this.x=boat.x+ahead*Math.sin(h)+4*this.east;
      this.z=boat.z+ahead*Math.cos(h)+4*this.north;
      this.clear=age<1 && water(this.x,this.z);
      if (cycle%2) for (let d=-10;this.clear && d<=10;d+=2)
        this.clear=water(this.x+d*this.east,this.z+d*this.north);
    }
    if (!this.clear || age>=9) { this.opacity=0; return; }
    const t=age-4, dt=Math.abs(t);
    const skim=cycle%2===1;
    const path=skim ? 9*t : 1.4*t+6*(t-.88*Math.tanh(t/.88));
    p.x=this.x+path*this.east;
    p.z=this.z+path*this.north;
    p.heading=Math.atan2(this.east,this.north)*180/Math.PI;
    // Abort a low pass before crossing a mast, including a rival's.
    if ((skim || t<=0) && dt<1.55) for (let i=0;i<boats.length;i++) {
      const b=boats[i];
      if ((b.x-p.x)**2+(b.z-p.z)**2<2.8**2) {
        this.clear=false;
        this.opacity=0;
        return;
      }
    }
    this.opacity*=ramp(Math.min(age,9-age));
    if (skim) {
      // Glide through the trough at full airspeed with the feet down.
      const low=Math.exp(-.28*t*t);
      const surface=height(p.x,p.z,time);
      p.y=4.8+(surface+.21-4.8)*low;
      this.pitch=Math.atan2((4.59-surface)*.56*t*low,9);
      p.bank=.14*Math.sin(time*1.9)*(1-low);
      const stroke=ramp((dt-.74)*1.8);
      p.flap=.18+.48*stroke*Math.sin(13*time);
      p.recovery=.65*stroke*Math.cos(13*time);
      this.fishing=t>=0 && cycle%4===1 ? "catch" : "osprey";
    } else {
      // The bill enters first. The body passes entirely below the wave
      // before opening the wings again on the way up.
      const u=t-.2, k=u<0 ? 2.9 : 1.36;
      const depth=Math.exp(-k*u*u);
      const span=(6.2-height(this.x,this.z,time))*Math.exp(.04*2.9);
      p.y=6.2-span*depth;
      this.pitch=Math.atan2(2*k*u*span*depth,1.4+6*Math.tanh(t/.88)**2);
      p.bank=.17*Math.sin(time*1.9)*(1-depth);
      const fold=ramp((.86-Math.abs(u))/.48);
      p.flap=.1+.55*(1-fold)*Math.sin(21*(t-.49));
      p.recovery=.7*(1-fold)*Math.cos(21*(t-.49));
      this.fold=fold;
      this.opacity*=ramp((p.y-height(this.x,this.z,time)+.38)/.19);
    }
    if(t>=0 && t<1.22) {
      const hit=this.ring;
      hit.x=this.x; hit.z=this.z;
      hit.radius=.087+.81*t;
      hit.strength=.86*(1-t/1.22);
      hit.spray=(skim ? 48 : 186)*ramp(1-t*5);
      hits.push(hit);
    }
  }
}
