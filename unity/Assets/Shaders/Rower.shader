Shader "TomTom/Rower"
{
    // One rower. Each vertex carries the joint it moves with and what it is dyed with.
    Properties
    {
        [HideInInspector] _Under ("Under water", Int) = 0
        [HideInInspector] _WriteDepth ("Depth", Int) = 1
        [HideInInspector] _Depth ("In front", Int) = 4
        [HideInInspector] _Where ("Where", Int) = 8
        [HideInInspector] _Source ("Source", Int) = 1
        [HideInInspector] _Dest ("Destination", Int) = 0
    }
    SubShader
    {
        Pass
        {
            Cull Off
            Blend [_Source] [_Dest]
            ZWrite [_WriteDepth]
            ZTest [_Depth]
            Stencil { ReadMask 2 Ref 2 Comp [_Where] }
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Lighting.cginc"
            float4 _Joints[42];
            float4 _Dyes[4];
            int _Under;
            struct Input { float4 p:POSITION; float3 n:NORMAL; float2 mark:TEXCOORD0; half4 colour:COLOR; };
            struct Varying { float4 pos:SV_POSITION; float3 p:TEXCOORD0; half3 n:TEXCOORD1; half3 colour:COLOR; };
            Varying vert(Input v)
            {
                Varying o;
                int k = 3*int(v.mark.x+.5);
                float4 x = _Joints[k], y = _Joints[k+1], z = _Joints[k+2];
                o.p = float3(dot(x,v.p),dot(y,v.p),dot(z,v.p));
                // The joints stretch along their own axes, so each axis is divided by its length twice over.
                float3 stretch = float3(dot(float3(x.x,y.x,z.x),float3(x.x,y.x,z.x)),
                    dot(float3(x.y,y.y,z.y),float3(x.y,y.y,z.y)),dot(float3(x.z,y.z,z.z),float3(x.z,y.z,z.z)));
                float3 n = v.n/max(stretch,.0001);
                o.n = float3(dot(x.xyz,n),dot(y.xyz,n),dot(z.xyz,n));
                o.pos = mul(UNITY_MATRIX_VP,float4(o.p,1));
                o.colour = v.colour.rgb*_Dyes[int(v.mark.y+.5)].rgb;
                return o;
            }
            half4 frag(Varying i):SV_Target
            {
                float3 ray = _WorldSpaceCameraPos-i.p;
                float3 n = normalize(i.n);
                n *= dot(n,ray) < 0 ? -1 : 1;
                if (_Under)
                {
                    float seen = .2*(1-smoothstep(0,.23,-i.p.y))*(1-smoothstep(10,29,length(ray)));
                    return half4(i.colour*float3(.42,.61,.56),seen);
                }
                riverClip(i.p.y);
                return half4(mist(direct(i.colour,n,normalize(ray),.16),ray),1);
            }
            ENDCG
        }
    }
}
