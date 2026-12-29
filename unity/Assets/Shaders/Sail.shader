Shader "TomTom/Sail"
{
    Properties
    {
        _MainTex ("Cloth", 2D) = "white" {}
        _Ink ("Two-sided numbers", 2D) = "black" {}
        _Opacity ("Opacity", Float) = 1
        [HideInInspector] _Belly ("Camber", Vector) = (0,0,0,0)
        [HideInInspector] _Ahead ("Way ahead, x and z", Vector) = (0,0,0,0)
    }
    SubShader
    {
        Tags { "Queue"="Transparent-10" "RenderType"="Transparent" "TomCaster"="Sail" }
        Pass
        {
            Cull Off ZWrite On
            Blend SrcAlpha OneMinusSrcAlpha
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Lighting.cginc"
            #include "Rig.cginc"
            sampler2D _MainTex, _Ink;
            float _Opacity;
            float4 _Ahead;
            struct Input { float4 p:POSITION; float2 uv:TEXCOORD0; };
            struct Varying { float4 pos:SV_POSITION; float2 uv:TEXCOORD0; float3 p:TEXCOORD1; float3 n:TEXCOORD2; };
            Varying vert(Input v)
            {
                Varying o;
                float3 normal;
                v.p = trimSail(v.p,normal);
                o.pos = UnityObjectToClipPos(v.p);
                o.p = mul(unity_ObjectToWorld,v.p).xyz;
                o.n = UnityObjectToWorldNormal(normal);
                o.uv = v.uv;
                return o;
            }
            half4 frag(Varying i) : SV_Target
            {
                riverClip(i.p.y);
                float3 eye = _WorldSpaceCameraPos - i.p;
                float3 view = normalize(eye);
                float3 n = normalize(i.n);
                float face = step(0,dot(view,n));
                n *= 2*face-1;
                float2 uv = i.uv;
                float2 dx = ddx(uv)*float2(.5,1), dy = ddy(uv)*float2(.5,1);
                float4 ink = tex2Dgrad(_Ink, float2((uv.x+1-face)*.5,uv.y),dx,dy);
                float4 reverse = tex2Dgrad(_Ink,float2((uv.x+face)*.5,uv.y),dx,dy);
                float3 cloth = tex2D(_MainTex,uv).rgb;
                // Linear coverage keeps adjacent digits separate as a sail
                // turns away. Do not tint white lettering grey on dark cloth.
                cloth = lerp(cloth,reverse.rgb,reverse.a*.054);
                float3 print = ink.rgb*.92 + .047;
                cloth = sqrt(lerp(cloth*cloth,print*print,ink.a*.974));
                float2 clew = float2(uv.x-.046,uv.y*1.6);
                float wrinkle = sin(atan2(clew.y,clew.x)*47 + length(clew)*22);
                wrinkle *= .024 * saturate(1-2*length(clew));
                float weave = (tex2D(_Grain,uv*1.6).b-.5)*.029;
                float sun = dot(n,_Sun.xyz);
                float3 light = .924*_Skylight.rgb + _Sunlight.rgb*_Sunlight.a * (.17*saturate(sun) + .20*saturate(-sun)) + weave + wrinkle;
                float rim = pow(1-saturate(dot(view,n)),5);
                float3 rgb = cloth * light + rim*.055 + .032;
                // Her own sail thins between the lens and the way ahead. See src/render/clear-view.ts.
                float2 flat = -normalize(eye.xz);
                float aside = any(_Ahead.xy) ? degrees(atan2(abs(flat.x*_Ahead.y - flat.y*_Ahead.x),dot(flat,_Ahead.xy))) : 180;
                float thin = .62 * length(_Ahead.xy) * (1-smoothstep(3.5,10,aside));
                return half4(mist(rgb,eye), (.936 + ink.a*.06)*_Opacity*(1-thin));
            }
            ENDCG
        }
    }
}
