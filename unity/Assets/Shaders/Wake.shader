Shader "TomTom/Wake"
{
    SubShader
    {
        Tags { "Queue"="Transparent-30" }
        Pass
        {
            Cull Off ZWrite Off ZTest Always
            // Draw only over visible water, even when a crest crosses a strip triangle.
            Stencil { ReadMask 2 Ref 2 Comp Equal }
            Blend SrcAlpha OneMinusSrcAlpha
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Waves.cginc"
            struct Varying { float4 pos:SV_POSITION; float2 uv:TEXCOORD0; float3 p:TEXCOORD1; half4 col:COLOR; };
            Varying vert(float4 v:POSITION,float2 uv:TEXCOORD0,half4 colour:COLOR)
            {
                Varying o;
                float2 slope, wash; float fold;
                o.p = swell(v.xyz,slope,fold,wash);
                o.p.y += .029;
                o.pos = mul(UNITY_MATRIX_VP,float4(o.p,1));
                o.uv = uv;
                o.col = colour;
                return o;
            }
            half4 frag(Varying i) : SV_Target
            {
                float2 p = i.p.xz;
                float turbulence = tex2D(_Ripples,p*.154+_Clock*.009).b;
                float2 lace = tex2D(_Lace,p*1.3-_Clock*.005).rg;
                float flecks = lace.r;
                float r = i.uv.x*2-1;
                float foam = .6*flecks+.4*turbulence;
                float froth = smoothstep(.12,.84,1-abs(r+(.5-turbulence)*1.05+(.5-flecks)*.51));
                float strength = smoothstep(.17,.66,foam);
                float light = .90+.25*flecks;
                // A turbulent white lip breaks into individual bubbles
                // over a longer blue-green plume of entrained air.
                float lip = smoothstep(.51,.76,foam+.28*froth-.17*i.uv.y);
                float bubbles = smoothstep(.61,.8,lace.g+.21*turbulence);
                float3 foamTint = lerp(float3(.31,.77,.79),i.col.rgb,lip);
                return half4(foamTint*light,i.col.a*froth*(strength+.46*bubbles+.19*lip));
            }
            ENDCG
        }
    }
}
