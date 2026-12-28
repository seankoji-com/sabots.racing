Shader "TomTom/Paint"
{
    Properties
    {
        _MainTex ("Paint", 2D) = "white" {}
        _Tint ("Tint", Color) = (1,1,1,1)
        _Cockpit ("Cockpit", Color) = (.84,.835,.812,1)
        _Gloss ("Clear coat", Float) = .15
        _Hull ("Gelcoat", Float) = 0
        _Terrain ("Sandstone", Float) = 0
        _Distant ("Hillside", Float) = 0
        _Opacity ("Opacity", Float) = 1
        [HideInInspector] _WriteDepth ("Depth", Int) = 1
        [HideInInspector] _Source ("Source", Int) = 1
        [HideInInspector] _Dest ("Destination", Int) = 0
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "TomCaster"="Hull" }
        Pass
        {
            Cull Off
            Blend [_Source] [_Dest]
            ZWrite [_WriteDepth]
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #pragma multi_compile_instancing
            #include "Lighting.cginc"
            sampler2D _MainTex;
            half _Gloss, _Hull, _Terrain, _Distant, _Opacity;
            half4 _Tint, _Cockpit;
            struct Input
            {
                float4 p:POSITION; float3 n:NORMAL; float2 uv:TEXCOORD0; half4 rgb:COLOR;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };
            struct Varying { float4 pos:SV_POSITION; float3 p:TEXCOORD0; half3 n:TEXCOORD1; float2 uv:TEXCOORD2; half4 rgb:COLOR; };
            Varying vert(Input v)
            {
                Varying o;
                UNITY_SETUP_INSTANCE_ID(v);
                o.pos = UnityObjectToClipPos(v.p);
                o.p = mul(unity_ObjectToWorld,v.p).xyz;
                o.n = UnityObjectToWorldNormal(v.n);
                o.uv = v.uv;
                o.rgb = v.rgb;
                return o;
            }
            half4 frag(Varying i) : SV_Target
            {
                riverClip(i.p.y);
                float3 ray = _WorldSpaceCameraPos - i.p;
                float dist = length(ray);
                float3 n = normalize(i.n);
                float3 view = ray / max(.01, dist);
                float3 albedo = tex2D(_MainTex,i.uv).rgb * i.rgb.rgb;
                if (_Distant > 1.5) return half4(lerp(_Horizon.rgb*.96,albedo,.66),1);
                if (_Hull > .5)
                {
                    if (i.rgb.a < .25)
                    {
                        albedo *= lerp(1, _Tint.rgb, smoothstep(.44,.94,albedo.r));
                        albedo *= lerp(float3(.69,.82,.86),1,smoothstep(.05,.22,i.p.y));
                    }
                    else if (i.rgb.a < .75) albedo = _Cockpit.rgb;
                }
                else albedo *= _Tint.rgb;
                if (_Terrain > .5)
                {
                    float2 ground = i.p.xz + i.p.y*.72;
                    float grain = tex2D(_Grain,ground*.012).b;
                    float clumps = tex2D(_Grain,ground*.0011).b;
                    albedo *= (.56 + .42*grain + .24*clumps) * lerp(float3(.54,.64,.69),1,smoothstep(.1,1.3,i.p.y));
                }
                float3 rgb = direct(albedo,n,view,_Gloss);
                if (_Hull > .5) rgb *= lerp(1,float3(.67,.74,.82),fleetShade(i.p));
                rgb *= lerp(1,.9,_Distant);
                return half4(mist(rgb, dist), _Opacity);
            }
            ENDCG
        }
    }
}
