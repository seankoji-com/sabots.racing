Shader "TomTom/Jellyfish"
{
    SubShader
    {
        Tags { "Queue"="Transparent-29" }
        Pass
        {
            // Drawn where the eye looks through the river at something behind its surface.
            Cull Off ZWrite Off ZTest Greater
            Stencil { ReadMask 2 Ref 2 Comp Equal }
            Blend SrcAlpha OneMinusSrcAlpha
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"
            struct Varying { float4 pos:SV_POSITION; half4 colour:COLOR; };
            Varying vert(float4 p:POSITION, half4 colour:COLOR)
            {
                Varying o;
                o.pos = UnityObjectToClipPos(p);
                float range = max(length(_WorldSpaceCameraPos-mul(unity_ObjectToWorld,p).xyz),.01);
                o.colour = colour;
                o.colour.a *= smoothstep(.09,.52,_WorldSpaceCameraPos.y/range)*(1-smoothstep(7,16,range));
                return o;
            }
            half4 frag(Varying i):SV_Target { return i.colour; }
            ENDCG
        }
    }
}
