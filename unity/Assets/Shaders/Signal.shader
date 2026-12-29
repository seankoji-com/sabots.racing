Shader "TomTom/Signal"
{
    Properties { _Colour ("Signal", Color) = (1,.75,.15,1) _Line ("Line", Float) = 0
        [HideInInspector] _Where ("Water only", Int) = 8
        [HideInInspector] _WriteDepth ("Hides sails beyond it", Int) = 0 }
    SubShader
    {
        Tags { "Queue"="Transparent+10" }
        Pass
        {
            Cull Off ZWrite [_WriteDepth]
            // A line is lifted clear of the waves, and lights only the water that can be seen: River marks that with bit 1.
            Stencil { ReadMask 2 WriteMask 0 Ref 2 Comp [_Where] }
            Blend SrcAlpha OneMinusSrcAlpha
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Lighting.cginc"
            float4 _Colour;
            float _Line, _RibbonWind;
            struct Varying { float4 pos:SV_POSITION; float2 uv:TEXCOORD0; float fold:TEXCOORD1; };
            Varying vert(float4 p:POSITION,float2 uv:TEXCOORD0)
            {
                Varying o;
                float phase = _Clock*10 - uv.x*8;
                if (_Line < 0)
                {
                    phase = _Clock*(6+_RibbonWind*5)-uv.x*10;
                    p.z *= .75+.33*saturate(_RibbonWind);
                    p.x += .075*uv.x*cos(phase);
                    p.y += uv.x*(.07*sin(phase)-.25/(.4+2*_RibbonWind));
                }
                else if (_Line == 0)
                {
                    p.x += .075*uv.x*sin(phase);
                    p.y += .052*uv.x*cos(phase*1.3);
                }
                o.pos = UnityObjectToClipPos(p);
                o.uv = uv;
                o.fold = .88+.18*cos(phase)*uv.x;
                return o;
            }
            half4 frag(Varying i) : SV_Target
            {
                if (_Line > 0)
                {
                    float d = abs(i.uv.x-.5)*2;
                    float3 tint = _Line > 1.5 ? lerp(float3(.09,.15,.28),1,fmod(floor(i.uv.y*46)+step(.5,i.uv.x),2)) : float3(1,.92,.36);
                    // The bright core is never thinner than a pixel, or it would come and go with the distance.
                    return half4(tint, .19*saturate(1-d) + .74*(1-smoothstep(.07,max(.15,3*fwidth(i.uv.x)),d)));
                }
                float u = i.uv.x + abs(.5-i.uv.y)*.156;
                float stripe = _Line < 0 ? smoothstep(.30,.314,u) - smoothstep(.389,.40,u) +
                    smoothstep(.57,.584,u) - smoothstep(.657,.668,u) : 0;
                return half4(lerp(_Colour.rgb,1,stripe)*i.fold,_Colour.a);
            }
            ENDCG
        }
    }
}
