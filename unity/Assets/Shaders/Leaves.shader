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
            float4 _Leeward;
            struct Input { float4 p:POSITION; float2 uv:TEXCOORD0; float3 pivot:TEXCOORD1; half4 colour:COLOR; };
            struct Varying { float4 pos:SV_POSITION; float2 uv:TEXCOORD0; float3 p:TEXCOORD1; half3 tint:COLOR; half2 cut:TEXCOORD2; };
            Varying vert(Input v)
            {
                Varying o;
                o.p = mul(unity_ObjectToWorld,v.p).xyz;
                // The trunk stays fixed. A travelling gust reaches the crown and the outer sprays.
                bool spray = v.colour.a < .25;
                float flex = spray ? v.colour.a*170 : v.pivot.y;
                float2 stem = o.p.xz;
                flex *= 1-smoothstep(105,225,length(stem-_WorldSpaceCameraPos.xz));
                float gust = dot(stem,float2(.17,-.113))-1.37*_Clock;
                o.p.xz += _Leeward.xy*flex*(.0031*sin(gust)+.0018*sin(2.31*_Clock-.29*stem.y)+(spray ? .0019*sin(gust*2.7+v.pivot.z) : 0));
                if (spray) o.p += UNITY_MATRIX_V[0].xyz*v.pivot.x;
                else if (v.colour.a < .75)
                {
                    float2 toEye = normalize(_WorldSpaceCameraPos.xz-o.p.xz+.0001);
                    o.p.xz += float2(-toEye.y,toEye.x)*v.pivot.x;
                }
                o.pos = mul(UNITY_MATRIX_VP,float4(o.p,1));
                o.cut = spray ? v.pivot.yz : 0;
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
                float3 leaf = tree.rgb * i.tint * (.66+.62*shade+.22*i.cut.y) * lerp(_Skylight.rgb,_Sunlight.rgb,saturate(1.5*shade-.35));
                leaf *= float3(.86,.975,1.02);
                leaf = (leaf - .31)*1.24 + .31;
                leaf *= .55 + .45 * smoothstep(.05,9,i.p.y);
                return half4(mist(leaf,_WorldSpaceCameraPos-i.p),saturate((tree.a-.16)*1.6));
            }
            ENDCG
        }
    }
}
