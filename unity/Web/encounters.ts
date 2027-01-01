import type { SurfaceImpact } from "../../src/render/water";

type Hull = { x:number; z:number; heading:number; speed:number };

// Plan one visitor in world space so a tack cannot drag it around.
export class Encounters {
  private next = -1;
  private start = -Infinity;
  private dolphin = false;
  private whale = false;
  private x = 0;
  private z = 0;
  private bearing = 0;
  private readonly ring: SurfaceImpact = { x:0, z:0, radius:0, strength:0, spray:0 };

  constructor(private random = Math.random) {}

  write(out: Float32Array, k: number, time: number, enabled: boolean, reset: boolean,
    boats: readonly Hull[], water: (x:number,z:number)=>boolean,
    height: (x:number,z:number,t:number)=>number, hits: SurfaceImpact[]) {
    out[k] = 0;
    if (reset || !enabled || this.next < 0) {
      this.start = -Infinity;
      this.next = enabled ? time + 18 + this.random()*9 : -1;
    }
    if (!enabled) return;
    if (time >= this.next) {
      const boat = boats[0], h = boat.heading*Math.PI/180;
      let side = this.random() < .5 ? -1 : 1;
      const choice = this.random();
      this.dolphin = choice < .55;
      this.whale = choice >= .97;
      const ahead = this.whale ? 130 : (this.dolphin ? 4.8 : 2.6) + Math.min(4, Math.max(0,boat.speed)*1.5);
      const east = Math.sin(h), north = Math.cos(h);
      const aside = this.whale ? 38 : this.dolphin ? 3 : 2.4;
      this.next = time + 5;
      // Keep a clear sight line and room for the fleet to sail past.
      let clear = false;
      for (let attempt=0; attempt<2 && !clear; attempt++, side = -side) {
        this.x = boat.x + ahead*east + side*aside*north;
        this.z = boat.z + ahead*north - side*aside*east;
        this.bearing = h + side*(this.whale ? Math.PI/2 : this.dolphin ? 1.12 : 2.52);
        if (this.whale) {
          // Only across a broad, uninterrupted reach. Check the sight line
          // and the width of the dive corridor on the two possible sides.
          clear = true;
          for (let j=1; clear && j<=26; j++)
            clear = water(boat.x+(this.x-boat.x)*j/26,boat.z+(this.z-boat.z)*j/26);
          for (let d=-10; clear && d<=25; d+=5) {
            const x=this.x+side*d*north, z=this.z-side*d*east;
            clear = water(x,z) && water(x+east*6,z+north*6) && water(x-east*6,z-north*6);
          }
          for (let i=1; clear && i<boats.length; i++)
            clear = (boats[i].x-this.x)**2+(boats[i].z-this.z)**2 > 45**2;
          continue;
        }
        clear = true;
        for (let i=1; i<boats.length; i++) {
          const dx=boats[i].x-boat.x, dz=boats[i].z-boat.z;
          const lateral = side*(dx*north-dz*east), along = dx*east+dz*north;
          if (lateral > .4 && lateral < aside+3 && along > -4 && along < ahead+3) {
            clear = false;
            break;
          }
        }
        for (let d = this.dolphin ? -4 : 0; clear && d <= 4; d++)
          clear = water(this.x+d*Math.sin(this.bearing),this.z+d*Math.cos(this.bearing));
      }
      if (!clear) return;
      this.start = time;
      this.next = time + 27 + this.random()*36;
    }
    const age = time-this.start;
    if (age < 0 || age > (this.whale ? 9 : this.dolphin ? 2.45 : 4.6)) return;
    const dx = Math.sin(this.bearing), dz = Math.cos(this.bearing);
    if (this.whale) {
      // The back rolls clear before the flukes lift and slip under.
      const dive = Math.max(0,age-4);
      out[k] = 3;
      out[k+1] = this.x+dx*age*1.7;
      out[k+2] = -.46-.7*Math.max(0,2-age)**2-.34*dive*dive;
      out[k+3] = this.z+dz*age*1.7;
      out[k+4] = this.bearing*180/Math.PI;
      out[k+5] = Math.min(62,18*dive);
      out[k+6] = age;
      return;
    }
    const t = age-.83, d = this.dolphin ? 4.3*t : .65*age;
    const x = this.x+dx*d, z = this.z+dz*d;
    // The splash stays at the point of entry after the animal has submerged.
    if (!this.dolphin || Math.abs(t) < .83) {
      for (let i=0; i<boats.length; i++) {
        const b = boats[i];
        if ((x-b.x)**2+(z-b.z)**2 < 2.56) {
          this.start = -Infinity;
          return;
        }
      }
      const lift = this.dolphin ? .91-4.905*t*t :
        -.022+.026*Math.sin(6*age)-.62*Math.max(0,1-Math.min(age,4.6-age)/.85)**2;
      out[k] = this.dolphin ? 1 : 2;
      out[k+1] = x; out[k+2] = height(x,z,time)+lift; out[k+3] = z;
      out[k+4] = this.bearing*180/Math.PI + (this.dolphin ? 0 : 9*Math.sin(3*age));
      out[k+5] = this.dolphin ? Math.atan2(9.81*t,4.3)*180/Math.PI : 6*Math.cos(4*age);
      out[k+6] = age;
    }
    const event = this.dolphin ? (t < .43 ? -.43 : .43) : Math.floor(age/.78)*.78;
    const since = (this.dolphin ? t : age)-event;
    if (since < 0 || since > 1.1 || (!this.dolphin && age < .78)) return;
    const ring = this.ring, at = this.dolphin ? 4.3*event : .65*event-.21;
    ring.x = this.x+dx*at; ring.z = this.z+dz*at;
    ring.radius = .14+since*.93;
    ring.strength = (this.dolphin ? 1 : .46)*(1-since/1.1);
    ring.spray = this.dolphin ? 310*Math.max(0,1-since*4) : 0;
    hits.push(ring);
  }
}
