Shader "TomTom/SkyMap"
{
    Properties { _Low ("Horizon only", Float) = 0 }
    SubShader
    {
        Pass
        {
            Cull Off ZWrite Off ZTest Always
            CGPROGRAM
            #pragma vertex vert_img
            #pragma fragment frag
            #pragma target 3.0
            #include "Lighting.cginc"
            float _Low;
            float3 look(float bearing, float height)
            {
                float s,c;
                sincos(bearing,s,c);
                float flat = sqrt(1-height*height);
                return skyLight(float3(s*flat,height,c*flat));
            }
            half4 frag(v2f_img i):SV_Target
            {
                float bearing = (i.uv.x-.5)*6.2831853;
                if (_Low < .5) return half4(develop(look(bearing,sin(i.uv.y*1.5707963))*_Hour.w),1);
                // Several places a few degrees up, so a single cloud does not colour a whole bank, and none of them
                // brighter than a bright sky: the sun itself is not haze.
                float3 light = 0;
                for (int k = 0; k < 12; k++)
                {
                    float3 tap = look(bearing+.03*(floor(k/4.)-1),.03+.028*fmod(k,4));
                    light += tap*min(1,1.7/max(tap.r,max(tap.g,tap.b)));
                }
                return half4(develop(light/12*_Hour.w),1);
            }
            ENDCG
        }
    }
}
