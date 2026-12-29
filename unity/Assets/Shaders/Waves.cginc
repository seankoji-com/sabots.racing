#ifndef TOM_WAVES_INCLUDED
#define TOM_WAVES_INCLUDED
#include "Lighting.cginc"
float4 _Waves[8];
float3 _Centre;
float4 _Motor;

// Stern-relative wash. The 0.36 slope, 2.6 m spacing and 55 m run-out also
// govern the boat's response to the passing ferries in src/sim/wash.ts.
float2 motorWash(float2 p)
{
    float2 d = p-_Motor.xy;
    float back = -dot(_Motor.zw,d);
    if (back <= 0 || back >= 55) return 0;
    float side = dot(float2(-_Motor.w,_Motor.z),d);
    float across = abs(side);
    float angle = side < 0 ? 1.7 : 0;
    float loose = saturate(back*.0625);
    float inset = .36*back - across + loose*(.3*sin(back*.29+angle) + .16*sin(back*.71+2*angle+1.1));
    float ridge = clamp(floor(inset/2.6+.5),0,2);
    float height = 1-smoothstep(0,1.2,abs(inset-ridge*2.6));
    height *= 1-.45*loose*(.5+.5*sin(back*.47-ridge*2.1+3*angle))*(.6+.4*sin(back*1.13+ridge*4));
    float trail = (1-smoothstep(.4+back*.03,1.5+back*.13,across))*(1-smoothstep(4,42,back));
    return float2(height*saturate((55-back)/15),trail);
}

// Each wave carries its horizontal wave vector, amplitude and current phase.
// Use the same eight components as the fixed-step model's buoyancy sampler.
float3 swell(float3 p, out float2 slope, out float fold, out float2 wash)
{
    float radius = max(abs(p.x-_Centre.x),abs(p.z-_Centre.z));
    float3 d = 0;
    slope = 0;
    fold = 0;
    [unroll] for (int i = 0; i < 8; i++)
    {
        float4 wave = _Waves[i];
        float invK = rsqrt(max(.0001,dot(wave.xy,wave.xy)));
        float fade = 1-smoothstep(10+4*invK,18+15*invK,radius);
        float a = wave.z*fade;
        float s,c;
        sincos(dot(wave.xy,p.xz)+wave.w,s,c);
        d.xz += .68*a*invK*c*wave.xy;
        d.y += s*a;
        slope += wave.xy*c*a;
        fold += s*a/invK;
    }
    wash = motorWash(p.xz);
    d.y += wash.x*.26;
    return p+d;
}
#endif
