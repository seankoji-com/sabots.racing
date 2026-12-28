Shader "TomTom/Sailor"
{
    Properties
    {
        [HideInInspector] _Pose ("Crew", Vector) = (0,0,0,0)
        _MainTex ("Kit", 2D) = "white" {}
        _Opacity ("Visibility", Float) = 1
        [HideInInspector] _WriteDepth ("Depth", Int) = 1
        [HideInInspector] _Source ("Source", Int) = 1
        [HideInInspector] _Dest ("Destination", Int) = 0
    }
    SubShader
    {
        Tags { "TomCaster"="Sailor" }
        Pass
        {
            Cull Off
            Blend [_Source] [_Dest]
            ZWrite [_WriteDepth]
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Lighting.cginc"
            #include "Rig.cginc"
            sampler2D _MainTex;
            half _Opacity;
            struct Input { float4 p:POSITION; float3 n:NORMAL; float2 uv:TEXCOORD0; float3 hike:TEXCOORD1; float3 duck:TEXCOORD2; };
            struct Varying { float4 pos:SV_POSITION; float2 uv:TEXCOORD0; float3 p:TEXCOORD1; half3 n:TEXCOORD2; };
            Varying vert(Input v)
            {
                Varying o;
                v.p = balanceBoat(v.p,v.hike,v.duck);
                o.pos = UnityObjectToClipPos(v.p);
                o.p = mul(unity_ObjectToWorld,v.p).xyz;
                o.n = UnityObjectToWorldNormal(v.n);
                o.uv = v.uv;
                return o;
            }
            half4 frag(Varying i) : SV_Target
            {
                riverClip(i.p.y);
                float3 rgb = tex2D(_MainTex,i.uv).rgb;
                float3 ray = _WorldSpaceCameraPos - i.p;
                float3 n = normalize(i.n);
                float light = smoothstep(.12,.55,i.p.y) * .23+.93;
                float rim = pow(1-saturate(dot(n,normalize(ray))),3);
                return half4(mist(direct(rgb,n,normalize(ray),.15)*light+.037+rim*.066,length(ray)),_Opacity);
            }
            ENDCG
        }
    }
}
