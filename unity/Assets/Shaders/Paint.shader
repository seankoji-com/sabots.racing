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
        _Windows ("Waterfront glazing", Float) = 0
        _Opacity ("Opacity", Float) = 1
        [HideInInspector] _Swim ("Swimming", Vector) = (0,0,0,0)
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
            // Static scenery and racing boats need no animation instructions.
            #pragma multi_compile_local_vertex __ DECK_GUEST SWIMMING
            #include "Lighting.cginc"
            sampler2D _MainTex, _GroundShade;
            float4 _Swim;
            half _Gloss, _Hull, _Terrain, _Distant, _Opacity, _Windows;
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
                #if defined(DECK_GUEST)
                {
                    // The two outer guests move in counterpoint. Keep soles
                    // and the stereo planted and let the arms follow through.
                    float phase = _Clock * 6.283185 + floor(v.uv.x)*1.32;
                    v.uv.x = frac(v.uv.x);
                    float bend = saturate((v.p.y-.36)*1.12);
                    v.p.x += bend * (.044 + .052*saturate((v.p.y-1.32)*2))*sin(phase);
                    v.p.y -= bend * (.023 + .021*cos(2*phase));
                    v.p.z += bend * .039*cos(phase);
                }
                #elif defined(SWIMMING)
                if (_Swim.x != 0 || _Swim.y != 0)
                {
                    // Two quadrature phases make a bend that travels down the fish, as ../../../src/render/fish.ts.
                    float s = (.24+v.p.z/1.48)/.58;
                    float2 wave = float2(sin(5*s),cos(5*s));
                    v.p.x += 1.48*.049*s*s*dot(_Swim.xy,wave);
                    v.n.z -= .049*s/.58*v.n.x*dot(_Swim.xy,2*wave+5*s*float2(wave.y,-wave.x));
                }
                // Flukes move vertically, the fur seal sculls with its hind flippers.
                float tail = saturate(-v.p.z);
                v.p.xy += tail*tail*_Swim.wz;
                v.n.z += 2*tail*dot(v.n.xy,_Swim.wz);
                #endif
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
                // The city was painted in its own mist, for the afternoon.
                if (_Distant > 1.5) return half4(albedo*lerp(1,float3(1.04,.88,.80),_Hour.z),1);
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
                    albedo *= dot(tex2D(_GroundShade,i.p.xz/1280+.5).rgb,_Hour.xyz);
                    float2 ground = i.p.xz + i.p.y*.72;
                    float grain = tex2D(_Grain,ground*.012).b;
                    float clumps = tex2D(_Grain,ground*.0011).b;
                    albedo *= (.56 + .42*grain + .24*clumps) * lerp(float3(.54,.64,.69),1,smoothstep(.1,1.3,i.p.y));
                }
                float3 rgb = direct(albedo,n,view,_Gloss);
                if (_Windows > .5)
                {
                    // Catch the sun on dark glass, and bring up individual
                    // rooms through dusk without lighting the roof or trim.
                    float2 cell = frac(i.uv*8);
                    float2 room = floor(i.uv*float2(24,16));
                    float lit = frac(dot(room,float2(.618,.327)) + floor(i.p.y*.025)*.18);
                    float pane = 1-smoothstep(.18,.36,max(albedo.r,max(albedo.g,albedo.b)));
                    float incidence = saturate(dot(reflect(-view,n),_Sun.xyz));
                    float reveal = 1-smoothstep(.28,.44,abs(frac(cell.y*2)-.5));
                    rgb += float3(1,.66,.32)*pane*(.48*pow(incidence,120)
                        + .38*_Hour.z*reveal*smoothstep(.68,.81,lit));
                }
                if (_Hull > .5)
                {
                    // The wet lower topsides pick up the sky along the rail and
                    // reflected green light underneath the chine.
                    float wet = 1-smoothstep(.045,.19,i.p.y);
                    float rim = 1-saturate(abs(dot(n,view)));
                    float3 bounce = float3(.025,.113,.118)*saturate(.45-n.y);
                    rgb += (bounce + _Skylight.rgb*rim*rim*(.067+.24*wet))*_Sunlight.a;
                    rgb *= lerp(1,float3(.67,.74,.82),fleetShade(i.p));
                }
                rgb *= lerp(1,.9,_Distant);
                return half4(mist(rgb, ray), _Opacity);
            }
            ENDCG
        }
    }
}
