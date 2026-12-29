Shader "TomTom/SunDepth"
{
    Properties
    {
        [HideInInspector] _Belly ("Camber", Vector) = (0,0,0,0)
        [HideInInspector] _Pose ("Crew", Vector) = (0,0,0,0)
    }
    CGINCLUDE
    #include "UnityCG.cginc"
    #include "Rig.cginc"
    float4 _Sun, _SunCentre;
    struct Varying { float4 pos:SV_POSITION; float depth:TEXCOORD0; };
    Varying projectDepth(float4 p)
    {
        Varying o;
        o.pos = UnityObjectToClipPos(p);
        o.depth = .5 + dot(mul(unity_ObjectToWorld,p).xyz-_SunCentre.xyz,_Sun.xyz)/64;
        return o;
    }
    Varying solidVertex(float4 p:POSITION) { return projectDepth(p); }
    Varying sailVertex(float4 p:POSITION)
    {
        float3 ignored;
        return projectDepth(trimSail(p,ignored));
    }
    Varying crewVertex(float4 p:POSITION, float3 hike:TEXCOORD1, float3 duck:TEXCOORD2)
    {
        return projectDepth(balanceBoat(p,hike,duck));
    }
    half4 frag(Varying i):SV_Target
    {
        return half4(EncodeFloatRG(clamp(i.depth,0,.9999)),0,1);
    }
    ENDCG
    SubShader
    {
        Tags { "TomCaster"="Hull" }
        Pass
        {
            Cull Off
            CGPROGRAM
            #pragma vertex solidVertex
            #pragma fragment frag
            #pragma target 3.0
            ENDCG
        }
    }
    SubShader
    {
        Tags { "TomCaster"="Sail" }
        Pass
        {
            Cull Off
            CGPROGRAM
            #pragma vertex sailVertex
            #pragma fragment frag
            #pragma target 3.0
            ENDCG
        }
    }
    SubShader
    {
        Tags { "TomCaster"="Sailor" }
        Pass
        {
            Cull Off
            CGPROGRAM
            #pragma vertex crewVertex
            #pragma fragment frag
            #pragma target 3.0
            ENDCG
        }
    }
}
