Shader "TomTom/SkyMap"
{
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
            float3 look(float bearing, float height)
            {
                float s,c;
                sincos(bearing,s,c);
                float flat = sqrt(1-height*height);
                return skyLight(float3(s*flat,height,c*flat),0);
            }
            half4 frag(v2f_img i):SV_Target
            {
                float bearing = (i.uv.x-.5)*6.2831853;
                return half4(develop(look(bearing,sin(i.uv.y*1.5707963))*_Hour.w),1);
            }
            ENDCG
        }
    }
}
