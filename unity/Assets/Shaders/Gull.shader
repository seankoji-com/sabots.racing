Shader "TomTom/Gull"
{
    SubShader
    {
        Tags { "Queue"="Transparent-4" }
        Pass
        {
            Cull Off
            Blend SrcAlpha OneMinusSrcAlpha
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Lighting.cginc"
            // Metres out and up, slope and twist of each rib. Its vertices are kept about their own place on the spar.
            float4 _Ribs[29];
            half _Opacity;
            struct Input { float4 p:POSITION; float3 n:NORMAL; float2 rib:TEXCOORD0; half4 colour:COLOR; };
            struct Varying { float4 pos:SV_POSITION; float3 p:TEXCOORD0; half3 n:TEXCOORD1; half3 colour:COLOR; };
            float3 turn(float3 v, float2 slope, float2 twist)
            {
                v = float3(v.x,twist.y*v.y+twist.x*v.z,twist.y*v.z-twist.x*v.y);
                return float3(slope.y*v.x-slope.x*v.y,slope.x*v.x+slope.y*v.y,v.z);
            }
            Varying vert(Input v)
            {
                Varying o;
                int rib = int(abs(v.rib.x)+.5);
                if (rib > 0)
                {
                    float4 at = _Ribs[rib-1];
                    // Fold the primaries aft along the tail during a plunge.
                    if (at.w > 4) {
                        v.p.z -= (at.w-4)*abs(v.rib.x)*.011;
                        at.w = 0;
                    }
                    float side = sign(v.rib.x);
                    float2 slope,twist;
                    sincos(side*at.z,slope.x,slope.y);
                    sincos(at.w,twist.x,twist.y);
                    v.p.xyz = turn(v.p.xyz,slope,twist)+float3(side*at.x,at.y,v.rib.y);
                    v.n = turn(v.n,slope,twist);
                }
                o.pos = UnityObjectToClipPos(v.p);
                o.p = mul(unity_ObjectToWorld,v.p).xyz;
                o.n = UnityObjectToWorldNormal(v.n);
                o.colour = v.colour.rgb;
                return o;
            }
            half4 frag(Varying i):SV_Target
            {
                float3 ray = _WorldSpaceCameraPos-i.p;
                return half4(mist(direct(i.colour,normalize(i.n),normalize(ray),.07),ray),_Opacity);
            }
            ENDCG
        }
    }
}
