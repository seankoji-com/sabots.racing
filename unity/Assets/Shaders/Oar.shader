Shader "TomTom/Oar"
{
    SubShader
    {
        Pass
        {
            Cull Off
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Lighting.cginc"
            float _Phase;
            struct Input
            {
                float4 p:POSITION;
                float3 q1:TEXCOORD1;
                float3 q2:TEXCOORD2;
                float3 q3:TEXCOORD3;
                half4 colour:COLOR;
            };
            struct Varying { float4 pos:SV_POSITION; float3 world:TEXCOORD0; half3 colour:COLOR; };
            Varying vert(Input v)
            {
                // A periodic interpolation through finish, recovery, catch and drive.
                float s,c;
                sincos(_Phase,s,c);
                float3 avg = .25*(v.p.xyz+v.q1+v.q2+v.q3);
                float3 motion = .5*(c*(v.p.xyz-v.q2)+s*(v.q1-v.q3));
                float3 adjust = .25*(c*c-s*s)*(v.p.xyz-v.q1+v.q2-v.q3);
                float4 p = float4(avg+motion+adjust,1);
                Varying o;
                o.pos = UnityObjectToClipPos(p);
                o.world = mul(unity_ObjectToWorld,p).xyz;
                o.colour = v.colour.rgb;
                return o;
            }
            half4 frag(Varying i):SV_Target
            {
                riverClip(i.world.y);
                float3 eye = _WorldSpaceCameraPos - i.world;
                float3 n = normalize(cross(ddy(i.world),ddx(i.world)));
                n *= sign(dot(n,eye));
                return half4(mist(direct(i.colour,n,normalize(eye),.16),length(eye)),1);
            }
            ENDCG
        }
    }
}
