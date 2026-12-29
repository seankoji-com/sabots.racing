Shader "TomTom/Breeze"
{
    SubShader
    {
        Tags { "Queue"="Transparent-20" }
        Pass
        {
            Cull Off ZWrite Off
            Blend SrcAlpha OneMinusSrcAlpha
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "UnityCG.cginc"
            float3 _Toward;
            struct Varying { float4 pos:SV_POSITION; float2 uv:TEXCOORD0; float3 wisp:TEXCOORD1; };
            Varying vert(float3 p:POSITION,float2 uv:TEXCOORD0,float3 wisp:TEXCOORD1)
            {
                float3 at = float3(p.x,.22,p.z);
                float3 up = normalize(cross(_Toward, _WorldSpaceCameraPos - at));
                float3 pos = at + p.y*(_Toward*(uv.x-.5) + up*(uv.y-.5)*.25);
                Varying o;
                o.pos = mul(UNITY_MATRIX_VP,float4(pos,1));
                o.uv = float2(.965-uv.x,(uv.y-.5)*.25);
                o.wisp = wisp;
                return o;
            }
            half4 frag(Varying i):SV_Target
            {
                float x = saturate(i.uv.x), y = i.uv.y;
                float strand = y - .012*sin(3.2*x)*sin(5*x-i.wisp.y);
                float split = strand - .014*x*sin(6*x-i.wisp.y+1);
                float width = max(.6*fwidth(y),lerp(.0034,.0012,x)*i.wisp.z);
                float scale = 1/max(width*width,1e-9);
                float soft = exp(-strand*strand*scale) + .35*exp(-split*split*scale*2.5)
                    + .08*exp(-strand*strand*scale/16);
                float along = smoothstep(-.02,.14,i.uv.x)*pow(1-x,1.5);
                return half4(.916,.954,.982,i.wisp.x*saturate(soft)*along);
            }
            ENDCG
        }
    }
}
