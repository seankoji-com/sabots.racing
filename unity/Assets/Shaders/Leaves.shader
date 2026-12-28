Shader "TomTom/Leaves"
{
    Properties { _MainTex ("River canopy", 2D) = "white" {} _Gloss ("Gloss", Float) = 0 }
    SubShader
    {
        Tags { "Queue"="AlphaTest" "RenderType"="TransparentCutout" }
        Pass
        {
            Cull Off
            AlphaToMask On
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Lighting.cginc"
            sampler2D _MainTex;
            struct Input { float4 p:POSITION; float2 uv:TEXCOORD0; float3 pivot:TEXCOORD1; half4 colour:COLOR; };
            struct Varying { float4 pos:SV_POSITION; float2 uv:TEXCOORD0; float3 p:TEXCOORD1; half3 tint:COLOR; half2 cut:TEXCOORD2; };
            Varying vert(Input v)
            {
                Varying o;
                o.p = mul(unity_ObjectToWorld,v.p).xyz;
                if (v.colour.a < .25) o.p += UNITY_MATRIX_V[0].xyz*v.pivot.x;
                else if (v.colour.a < .75)
                {
                    float2 toEye = normalize(_WorldSpaceCameraPos.xz-o.p.xz+.0001);
                    o.p.xz += float2(-toEye.y,toEye.x)*v.pivot.x;
                }
                o.pos = mul(UNITY_MATRIX_VP,float4(o.p,1));
                o.cut = v.pivot.yz;
                o.uv = v.uv;
                o.tint = v.colour.rgb;
                return o;
            }
            half4 frag(Varying i) : SV_Target
            {
                riverClip(i.p.y);
                float4 tree = tex2D(_MainTex,i.uv);
                float shade = tex2D(_Ripples,(i.p.xy+i.p.z*float2(.45,.29))*.037).a;
                tree.a *= 1-smoothstep(.49,.88,dot(i.cut,i.cut)+.33*(shade-.5));
                clip(tree.a-.24);
                float3 leaf = tree.rgb * i.tint * (.66+.62*shade+.22*i.cut.y) * _Sunlight.rgb;
                leaf *= float3(.86,.975,1.02);
                leaf = (leaf - .31)*1.24 + .31;
                leaf *= .55 + .45 * smoothstep(.05,9,i.p.y);
                return half4(mist(leaf,distance(i.p,_WorldSpaceCameraPos)),saturate((tree.a-.16)*1.6));
            }
            ENDCG
        }
    }
}
