#ifndef TOM_SKY_INCLUDED
#define TOM_SKY_INCLUDED
#include "UnityCG.cginc"

sampler2D _Grain, _Ripples, _Lace;
float4 _Sun, _Horizon, _Sunlight, _Skylight;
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

// The film and grade the original develops its picture with (../../../src/render/film-table.ts), on light already exposed.
float3 film(float3 v) { return (v*(v+.0245786)-.000090537)/(v*(.983729*v+.432951)+.238081); }
float3 develop(float3 light)
{
    light /= .6;
    float3 p = film(float3(dot(light,float3(.59719,.35458,.04823)),dot(light,float3(.076,.90834,.01566)),dot(light,float3(.0284,.13383,.83777))));
    float3 c = saturate(float3(dot(p,float3(1.60475,-.53108,-.07367)),dot(p,float3(-.10208,1.10813,-.00605)),dot(p,float3(-.00327,-.07276,1.07602))));
    float grey = dot(c,float3(.2126,.7152,.0722));
    float high = smoothstep(.04,.55,grey);
    c = saturate((grey+(c-grey)*1.06)*lerp(float3(.965,1,1.03),float3(1.018,1,.972),high));
    return lerp(12.92*c,1.055*pow(max(c,.0031308),1/2.4)-.055,step(.0031308,c));
}

// As ../../../src/render/environment/sky.ts. Hour holds which of the cloud picture's three lights is on, then the exposure.
sampler2D _Clouds, _Dome;
float4 _Hour;
float3 skyLight(float3 ray, float disk)
{
    float height = max(0,ray.y);
    float toward = saturate(dot(ray,_Sun.xyz));
    float west = _Hour.z;
    float scatter = pow(toward,5), glow = pow(toward,58);
    float disc = disk*smoothstep(.99994,.999978,toward);
    float3 horizon = lerp(float3(.925,1.17,1.46),float3(.92,.58,.46),west);
    float3 zenith = lerp(float3(.035,.245,.685),float3(.056,.113,.285),west);
    float3 air = lerp(horizon,zenith,1-exp(-6.9*height));
    float3 gold = lerp(float3(1,.86,.68),float3(1,.45,.17),west);
    air += gold*((.33+.66*west)*scatter+(1.02+1.65*west)*glow);
    air *= lerp(float3(.67,.80,.91),1,smoothstep(-.23,.02,ray.y));
    float2 uv = float2(atan2(ray.x,ray.z)/6.2831853+.5,asin(min(1,height))/1.5707963);
    float4 cloud = tex2Dlod(_Clouds,float4(uv,0,0));
    cloud.a *= cloud.a;
    float sun = dot(cloud.rgb,_Hour.xyz);
    float3 base = lerp(float3(.25,.32,.45),float3(.14,.121,.192),west);
    float3 direct = lerp(float3(3.51,3.44,3.3),float3(2.65,1.1,.45),west);
    float3 light = base+direct*sun*sun+gold*(.42*sun+glow*(1.5+3*sun));
    light += gold*(1-cloud.a)*scatter*1.35;
    float cover = cloud.a*smoothstep(.04,.23,height);
    float3 colour = lerp(air,light,cover);
    // Breaks in the clouds catch a narrow band of brilliant backlight.
    colour += gold*glow*cover*(1-cover)*5;
    return colour + gold*(85*disc+(7*disk)*pow(toward,620))*(1-.998*cover);
}

/** The cached cloud reflection, blurred by `level`. */
float3 skyColour(float3 dir, float level)
{
    return tex2Dlod(_Dome,float4(atan2(dir.x,dir.z)/6.2831853+.5,asin(saturate(dir.y))/1.5707963,0,max(0,level-1))).rgb;
}

/** The light the far banks fade into, warm on the sun's side of the river. */
float4 _HorizonGlow, _SunBearing;
float _HazeDensity;
float3 haze(float3 ray)
{
    float glow = max(0,-dot(normalize(ray.xz+.0001),_SunBearing.xy));
    return _Horizon.rgb+_HorizonGlow.rgb*(glow*glow*glow);
}
float3 mist(float3 rgb, float3 ray)
{
    // Mixed as light, near enough: the picture has already been developed.
    float3 air = haze(ray);
    float far = dot(ray,ray)*_HazeDensity*_HazeDensity;
    return sqrt(lerp(air*air, rgb*rgb, exp(-far)));
}
float3 daylight(float3 n, float3 view, float gloss)
{
    float sun = saturate(dot(n,_Sun.xyz));
    float spec = pow(saturate(dot(n,normalize(_Sun.xyz+view))), 18+gloss*100);
    return (.77 + .095*n.y) * _Skylight.rgb + _Sunlight.rgb * (.29*_Sunlight.a*sun + gloss*.27*spec);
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
