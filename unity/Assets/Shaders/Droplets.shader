Shader "TomTom/Droplets"
{
    SubShader
    {
        Tags { "Queue"="Transparent-16" }
        Pass
        {
            Cull Off ZWrite Off
            Blend SrcAlpha OneMinusSrcAlpha
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"
            struct Varying { float4 pos:SV_POSITION; half2 uv:TEXCOORD0; half4 colour:COLOR; };
            Varying vert(float4 p:POSITION, float2 uv:TEXCOORD0, half4 colour:COLOR)
            {
                Varying o;
                o.pos = UnityObjectToClipPos(p);
                o.uv = uv*2-1;
                o.colour = colour;
                return o;
            }
            half4 frag(Varying i):SV_Target
            {
                return half4(.92,.985,1,(1-smoothstep(.07,.92,dot(i.uv,i.uv)))*i.colour.a);
            }
            ENDCG
        }
    }
}
