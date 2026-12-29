Shader "TomTom/Sky"
{
    SubShader
    {
        Tags { "Queue"="AlphaTest+90" }
        Pass
        {
            Cull Off ZWrite Off ZTest LEqual
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Lighting.cginc"
            struct Varying { float4 pos:SV_POSITION; float3 dir:TEXCOORD0; };
            Varying vert(float4 p:POSITION)
            {
                Varying o;
                o.pos = mul(UNITY_MATRIX_VP,float4(_WorldSpaceCameraPos + p.xyz*1000,1));
                #if defined(UNITY_REVERSED_Z)
                o.pos.z = 0;
                #else
                o.pos.z = o.pos.w;
                #endif
                o.dir = p.xyz;
                return o;
            }
            half4 frag(Varying i) : SV_Target
            {
                float3 light = skyLight(normalize(i.dir));
                // Grain that stays put, so the smooth air does not band.
                light *= 1+(frac(52.9829189*frac(dot(i.pos.xy,float2(.06711056,.00583715))))-.5)*float3(.016,.016,.03);
                // No alpha: in the river's mirror that is what tells the sky from the banks and boats.
                return half4(develop(light*_Hour.w),0);
            }
            ENDCG
        }
    }
}
