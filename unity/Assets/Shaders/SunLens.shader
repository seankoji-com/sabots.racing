Shader "TomTom/SunLens"
{
    Properties { _Mirror ("Reflected bank", 2D) = "black" {} }
    SubShader
    {
        Tags { "Queue"="Overlay-10" }
        Pass
        {
            Cull Off ZWrite Off ZTest Always Blend One One
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Lighting.cginc"
            sampler2D _Mirror;
            float _MirrorMips;
            struct Varying { float4 pos:SV_POSITION; float2 offset:TEXCOORD0; half4 tint:COLOR; };

            // Read the silhouette the river already sees. The reflection
            // camera is below the eye, so its horizon is conservative.
            float visible(float2 axis)
            {
                float2 uv = float2(atan2(_Sun.x,_Sun.z)/6.2831853+.5,asin(_Sun.y)/1.5707963);
                float cover = tex2Dlod(_Clouds,float4(uv,0,1)).a;
                float aperture = 1 - cover*cover*smoothstep(.04,.23,_Sun.y);
                float4 reflected = mul(UNITY_MATRIX_VP,float4(_Sun.x,-_Sun.y,_Sun.z,0));
                float4 screen = ComputeScreenPos(reflected);
                float2 at = screen.xy/max(.001,screen.w);
                if (min(min(at.x,at.y),min(1-at.x,1-at.y)) > 0) {
                    float bank = tex2Dlod(_Mirror,float4(at,0,_MirrorMips)).a;
                    bank += tex2Dlod(_Mirror,float4(at+float2(.004,.005),0,_MirrorMips)).a;
                    bank += tex2Dlod(_Mirror,float4(at+float2(-.004,.005),0,_MirrorMips)).a;
                    aperture *= saturate(1-bank/3);
                }
                else aperture *= smoothstep(.12,.34,_Sun.y);
                // A dinghy's sail between the lens and sun eclipses it too.
                float eclipse = fleetShade(_WorldSpaceCameraPos);
                return aperture * (1-eclipse) * (1-smoothstep(.92,1.04,max(abs(axis.x),abs(axis.y))));
            }

            Varying vert(float4 corner:POSITION, float2 lens:TEXCOORD0)
            {
                Varying o;
                float4 sun = mul(UNITY_MATRIX_VP,float4(_Sun.xyz,0));
                float2 axis = sun.xy/max(.001,sun.w);
                float2 radius = lens.y*float2(_ScreenParams.y/_ScreenParams.x,1);
                o.pos = float4(lens.x*axis+corner.xy*radius,0,1);
                o.offset = corner.xy;
                float3 hue = lens.x > .99 ? lerp(float3(1,.88,.68),float3(1,.57,.27),_Hour.z) :
                    (lens.x > .4 || lens.x < -1 ? float3(.93,.45,.16) :
                     (lens.x > 0 || lens.x < -.7 ? float3(.24,.79,.76) : float3(.55,.79,.20)));
                o.tint = half4(hue*visible(axis)*step(.001,sun.w),lens.x > .99 ? 1 : 0);
                return o;
            }
            half4 frag(Varying i):SV_Target
            {
                float2 p = i.offset;
                float radius = length(p);
                if (i.tint.a > .5)
                {
                    // A six-bladed aperture. The narrow rays die out quickly
                    // enough to keep telltales legible across the sun.
                    float2 d = abs(p);
                    float spoke = min(d.y,abs(.866025*d.x-.5*d.y));
                    float rays = .095/(1+470*spoke);
                    float bloom = .32/(1+115*dot(p,p));
                    return half4(i.tint.rgb*(bloom+rays)*saturate(1-radius),0);
                }
                float edge = max(abs(p.y),dot(abs(p),float2(.866025,.5)));
                float rim = smoothstep(.63,.84,edge)*(1-smoothstep(.84,.98,edge));
                float3 fringe = float3(1-p.x*.32,1,1+p.x*.32);
                return half4(i.tint.rgb*fringe*(.084*saturate(1-edge*edge)+.035*rim),0);
            }
            ENDCG
        }
    }
}
