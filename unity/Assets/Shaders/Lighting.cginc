#ifndef TOM_SKY_INCLUDED
#define TOM_SKY_INCLUDED
#include "UnityCG.cginc"

sampler2D _Grain, _Ripples, _Lace;
float4 _Sun, _Horizon, _Zenith, _Sunlight;
float _Clock;
sampler2D _SunDepth;
float4 _SunCentre;
float4x4 _SunMatrix;
float _SunShade;

float fleetShade(float3 p)
{
    float2 at = mul(_SunMatrix,float4(p,1)).xy;
    float edge = max(abs(at.x),abs(at.y));
    if (_SunShade < .5 || edge >= 1) return 0;
    float depth = .5 + (dot(p-_SunCentre.xyz,_Sun.xyz)+.055)/64;
    // Interpolate four depth comparisons across the edge of the shadow.
    float2 pixel = (at*.5+.5)*1024-.5;
    float2 uv = (floor(pixel)+.5)/1024;
    float2 f = frac(pixel);
    float2 dx = float2(1./1024,0);
    float2 dy = dx.yx;
    float a = step(depth,DecodeFloatRG(tex2Dlod(_SunDepth,float4(uv,0,0)).rg));
    float b = step(depth,DecodeFloatRG(tex2Dlod(_SunDepth,float4(uv+dx,0,0)).rg));
    float c = step(depth,DecodeFloatRG(tex2Dlod(_SunDepth,float4(uv+dy,0,0)).rg));
    float d = step(depth,DecodeFloatRG(tex2Dlod(_SunDepth,float4(uv+dx+dy,0,0)).rg));
    return (1-smoothstep(.79,1,edge))*lerp(lerp(a,b,f.x),lerp(c,d,f.x),f.y);
}

float3 skyColour(float3 dir, float clouds)
{
    float elevation = saturate(dir.y);
    float3 sky = lerp(_Horizon.rgb, _Zenith.rgb, pow(elevation, .56));
    float sun = max(0,dot(dir,_Sun.xyz));
    sky += _Sunlight.rgb * (.13*pow(sun,7) + .38*pow(sun,72) + 2*pow(sun,2400));
    if (clouds > 0 && dir.y > .012)
    {
        // Project the cloud deck above the camera. The two noise bands in the
        // wave table share a lookup and follow the same slow drift.
        float2 p = dir.xz / (.10 + elevation) * float2(.124,.172) + float2(.00041*_Clock,.51);
        half2 bank = tex2D(_Ripples,p*.63).ab;
        half2 roll = tex2D(_Ripples,p*1.43+.31).ab;
        half2 fringe = tex2D(_Ripples,p*3.75).ab;
        float haze = dot(bank,half2(.39,.15))+dot(roll,half2(.24,.068))+dot(fringe,half2(.12,.032));
        float density = smoothstep(.516,.589,haze) * smoothstep(.012,.087,elevation);
        float silver = saturate(.29+.54*bank.y+.49*roll.x+.23*fringe.y-1.7*max(0,haze-.57));
        float3 cloud = lerp(float3(.58,.64,.73),1.0,silver) * _Sunlight.rgb;
        sky = lerp(sky,cloud,density*.93);
    }
    return sky;
}

float3 mist(float3 rgb, float dist)
{
    float visibility = exp2(-.00000128*dist*dist - .00028*max(0,dist-50));
    return lerp(_Horizon.rgb*.96, rgb, visibility);
}
float3 daylight(float3 n, float3 view, float gloss)
{
    float sun = saturate(dot(n,_Sun.xyz));
    float spec = pow(saturate(dot(n,normalize(_Sun.xyz+view))), 18+gloss*100);
    return (.77 + .095*n.y) * float3(.99,.995,1.02) + _Sunlight.rgb * (.29*sun + gloss*.27*spec);
}
float3 direct(float3 albedo, float3 n, float3 view, float gloss)
{
    float fresnel = pow(1-saturate(abs(dot(n,view))), 3.0);
    float spec = pow(saturate(dot(n,normalize(_Sun.xyz+view))), 25+gloss*130);
    return albedo * daylight(n,view,gloss) + gloss * (.085*fresnel*_Horizon.rgb + spec*.21*_Sunlight.rgb);
}
void riverClip(float h)
{
    if (_WorldSpaceCameraPos.y < 0) clip(h+.012);
}
#endif
