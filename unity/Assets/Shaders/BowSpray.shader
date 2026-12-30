Shader "TomTom/BowSpray"
{
    SubShader
    {
        Tags { "Queue"="Transparent-17" }
        Pass
        {
            Cull Off ZWrite Off
            Blend SrcAlpha OneMinusSrcAlpha
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "UnityCG.cginc"
            float _Clock;
            float4 _Bows[22], _Headings[22];
            float4 _BowContact; // load, rail, signed impulse, seconds since impact
            struct Varying { float4 pos:SV_POSITION; half3 spot:TEXCOORD0; };
            Varying vert(float3 seed:POSITION,float2 uv:TEXCOORD0)
            {
                Varying o;
                int i = int(seed.x);
                float4 boat = _Bows[i], dir = _Headings[i];
                if (boat.w <= 0) { o.pos = float4(2,2,2,1); o.spot = 0; return o; }
                float rail = sign(seed.y-.5);
                float period = .45+.15*seed.y;
                float t = frac(_Clock/period+seed.y)*period;
                float strength = boat.w;
                if (i == 0) {
                    strength *= 1 + .47*rail*_BowContact.y;
                    if (_BowContact.z*rail > 0 && _BowContact.w < .51) {
                        // The first droplets leave the struck shoulder at
                        // the sound onset. Stagger the fan behind them.
                        float age = _BowContact.w - .074*seed.y;
                        float pulse = abs(_BowContact.z) * (1-smoothstep(.25,.51,age));
                        strength += 1.2*pulse*step(0,age);
                        if (pulse > .01) t = max(age,0);
                    }
                }
                strength = saturate(strength);
                float lift = (.62+seed.z*1.76)*(.48+.52*strength);
                float2 across = float2(dir.y,-dir.x)*rail;
                float2 along = dir.xy;
                float3 at = boat.xyz;
                at.xz += along*(.92-.49*seed.z-.83*dir.z*t) + across*(.39+.12*seed.z+t*(.8+seed.z));
                at.y += .035+.35*dir.w + lift*t - 4.905*t*t;
                float radius = (.009+.023*frac(seed.z*32))*(.4+.60*strength);
                float2 disc = uv*2-1;
                at += (UNITY_MATRIX_V[0].xyz*disc.x+UNITY_MATRIX_V[1].xyz*disc.y*1.16)*radius;
                o.pos = mul(UNITY_MATRIX_VP,float4(at,1));
                o.spot = half3(disc,strength*(1-smoothstep(.125,.225,t/lift)));
                return o;
            }
            half4 frag(Varying i):SV_Target
            {
                float soft = 1-smoothstep(.07,.92,dot(i.spot.xy,i.spot.xy));
                return half4(.92,.985,1,soft*i.spot.z*.89);
            }
            ENDCG
        }
    }
}
