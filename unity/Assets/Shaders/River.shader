Shader "TomTom/River"
{
    Properties { _Mirror ("Reflected bank", 2D) = "white" {} }
    SubShader
    {
        Tags { "Queue"="AlphaTest+20" }
        Pass
        {
            Cull Off
            // Bit 0 excludes the cockpit. Bit 1 marks exposed water for the wake ribbons.
            Stencil { ReadMask 1 WriteMask 2 Ref 3 Comp NotEqual Pass Replace }
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Waves.cginc"
            sampler2D _Mirror, _Gusts;
            float4 _Mirror_TexelSize;
            float _MirrorMips;
            float _WindPower, _GustRange, _GustTile, _Sparkle;
            float2 _Breeze, _Shutter;
            float4 _Hits[10];
            int _HitCount;
            struct Varying { float4 pos:SV_POSITION; float4 screen:TEXCOORD0; float3 p:TEXCOORD1; float3 wave:TEXCOORD2; float2 wash:TEXCOORD3; };
            Varying vert(float4 p:POSITION)
            {
                Varying o;
                float3 world = mul(unity_ObjectToWorld,p).xyz;
                float2 slope; float crest;
                o.p = swell(world,slope,crest,o.wash);
                o.pos = mul(UNITY_MATRIX_VP,float4(o.p,1));
                o.screen = ComputeScreenPos(o.pos);
                o.wave = float3(slope,crest);
                return o;
            }
            float2 capillary(float2 p, float2 dir, float span, float drift)
            {
                float2 side = float2(dir.y,-dir.x);
                float2 uv = float2(dot(dir,p)-drift,dot(side,p)) / span;
                float2 slopes = (tex2D(_Ripples,uv).rg-.5)*7.2;
                return dir*slopes.x + side*slopes.y;
            }
            // Motion blur, as water/fragment.ts: the finest ripples drawn where they were when the shutter opened and closed.
            float2 exposed(float2 p, float2 travel, float2 dir, float span, float drift)
            {
                if (dot(travel,travel) == 0) return capillary(p,dir,span,drift);
                return .5*(capillary(p-travel,dir,span,drift)+capillary(p+travel,dir,span,drift));
            }
            half4 frag(Varying i) : SV_Target
            {
                float3 ray = _WorldSpaceCameraPos-i.p;
                float dist = length(ray);
                float3 view = ray/max(dist,.0001);
                float2 p = i.p.xz;
                float2 crosswind = float2(_Breeze.y,-_Breeze.x);
                float drift = _Clock*.73;
                float draw = saturate(30/max(1,dist));
                float pull = tex2D(_Ripples,(p-_Breeze*drift*.52)*.017).a;
                float gust = _GustRange > 0 ? (255*tex2D(_Gusts,p/max(1,_GustTile)).r-128)/127 : 0;
                float nearWater = 1-smoothstep(140,260,dist);
                float paw = _GustRange > 0 ? smoothstep(.12,.44,gust+.42*(pull-.5))*nearWater : 0;
                float lull = smoothstep(.08,.65,-gust-.24*(pull-.5))*nearWater;
                float2 rough = capillary(p,normalize(_Breeze+.95*crosswind),7.9,drift*.95)*lerp(.045,.079,1-draw);
                rough += capillary(p-3.1,normalize(_Breeze-1.1*crosswind),33,drift*1.7)*lerp(.023,.058,1-draw);
                float2 travel = _Shutter*(1-smoothstep(5,20,dist));
                rough += exposed(p,travel,normalize(_Breeze-.55*crosswind),2.9,drift*.52)*.071;
                rough += exposed(p+1.7,travel,normalize(_Breeze-.8*crosswind),1.13,drift*.31)*.072*draw;
                rough *= _WindPower*(.75 + .82*pull + .63*i.wash.x)*(1+_GustRange*gust+.38*paw);
                // Rings where an oar or a fish has just broken the surface.
                float ringing = 0;
                if (_HitCount > 0 && dist < 40)
                {
                    float2 broken = tex2Dlod(_Lace,float4(p*.9,0,0)).rg;
                    for (int j = 0; j < 10; j++)
                    {
                        if (j >= _HitCount) break;
                        float4 hit = _Hits[j];
                        float2 from = p-hit.xy;
                        if (any(abs(from) > hit.z+.3)) continue;
                        float radius = length(from);
                        if (radius > hit.z+.3) continue;
                        float crest = radius-hit.z+.21*rough.x+.17*(broken.r-.5);
                        float strength = hit.w*smoothstep(.25,.69,.6*broken.g+.4*pull+.36*rough.y);
                        float3 offsets = (crest+float3(0,.135,.246))/(.024+.0008*dist);
                        float crests = dot(float3(1,.64,.38),exp(-offsets*offsets));
                        float core = (1-smoothstep(.12,.37,hit.z))*(1-smoothstep(.055,.24,radius+.19*(broken.r-.5)));
                        rough += strength*(.39*crests*from/max(radius,.02)+core*rough);
                        float eddy = smoothstep(.18,.78,broken.r+.5*rough.x+.17*sin(dot(from,float2(18,28))));
                        ringing = max(ringing,max((.24+.76*eddy)*.31*strength*crests,core*hit.w*(.44+.83*broken.g)));
                    }
                }
                float2 slope = i.wave.xy * (.87+.45*i.wave.z) + rough;
                float3 n = normalize(float3(-slope.x,1,-slope.y));
                float incidence = saturate(max(.034, dot(n,view)));
                float3 reflected = reflect(-view,n);
                float grazing = 1-incidence;
                float fresnel = .022 + .95*grazing*grazing*grazing*grazing*(.2+.8*grazing);
                float2 mirrorUv = i.screen.xy / i.screen.w;
                float2 normalView = mul((float3x3)UNITY_MATRIX_V, float3(n.x,0,n.z)).xy;
                float2 offset = float2(normalView.x*.58, dot(n.xz,view.xz)*1.22) * (.15+.25*draw);
                float2 sampleUv = mirrorUv + offset;
                float margin = min(min(sampleUv.x, 1-sampleUv.x),min(sampleUv.y,1-sampleUv.y));
                // Bright clouds are held back a little, as they are in the original's water, and never sharp: every face is
                // crinkled finer than it is drawn, and would show a cloud's edge as torn paper.
                float3 reflectedSky = skyColour(normalize(float3(reflected.x,max(.04,reflected.y),reflected.z)),3.7+1.2*(1-draw))*.86;
                // Filter subpixel highlights where ripples stretch a single reflected
                // sail across many texels. Limit blur so the sail colours stay legible.
                float2 spread = fwidth(sampleUv)*_Mirror_TexelSize.zw;
                float level = _MirrorMips * clamp(.5*log2(max(1,dot(spread,spread)))-1.75,.35,2.8);
                float4 mirrored = tex2Dlod(_Mirror,float4(clamp(sampleUv,.003,.997),0,level));
                float3 scene = mirrored.rgb*float3(.84,.90,.985);
                scene = lerp(reflectedSky, scene, smoothstep(-.003,.033,margin)*smoothstep(0,.55,mirrored.a));
                float3 deep = lerp(float3(.019,.119,.146),float3(.081,.333,.331),saturate(.30+3.4*i.p.y+pull*.51));
                // Light shining through steepening crests. Resolve the thin
                // turquoise edge with the same wave and capillary samples.
                float facing = dot(_Sun.xz,n.xz);
                float ridge = saturate(5.2*i.p.y + 1.8*i.wave.z - .23);
                float through = saturate(-dot(view,_Sun.xyz)+.32);
                deep *= .90+.76*facing;
                deep += float3(.018,.23,.178)*ridge*(.31+through)*(.65+pull);
                float glint = saturate(dot(_Sun.xyz,reflected));
                // Gamma output needs the two light contributions mixed in
                // approximately linear space. Preserve glints from pale sails.
                float3 reflectedLight = lerp(scene,reflectedSky,.045+.059*pull);
                float3 body = deep*_Sunlight.rgb;
                float3 rgb = sqrt(lerp(body*body,reflectedLight*reflectedLight,fresnel));
                rgb *= max(.60,1+.42*lull-.42*paw*(.55+.9*pull));
                rgb *= lerp(1,float3(.80,.95,1.14),paw);
                // Narrow white flashes on the right facets. A longer apricot
                // trail forms as sunlight skims the waves toward evening.
                float shade = fleetShade(i.p);
                float low = 1 - smoothstep(.08,.72,_Sun.y);
                float align = saturate(dot(normalize(-view.xz+1e-5),_SunBearing.xy));
                float path = pow(align,24) * low;
                float facet = glint*glint;
                float flash = pow(facet,570) * (1.5 + _Sparkle*2.25);
                float glimmer = pow(facet,44)*(.32 + .23*path);
                float dash = smoothstep(.046,.105,abs(rough.x + .64*rough.y));
                float glancing = pow(glint,16)*dash * (.16+.34*path);
                float glitter = flash + glimmer + _Sparkle*glancing;
                float3 gold = lerp(float3(1,.96,.88), float3(1,.64,.28),_Hour.z);
                rgb += gold * (glitter+.071*path) * (1-shade);
                rgb *= lerp(1,float3(.58,.71,.81),shade);
                float2 threads = p*1.42+.113*rough;
                float2 lace = tex2D(_Lace,threads).rg;
                if (dot(travel,travel) > 0)
                    lace = (lace+tex2D(_Lace,threads-1.42*travel).rg+tex2D(_Lace,threads+1.42*travel).rg)/3;
                float surge = saturate(1.06*i.wash.x+.74*i.wash.y);
                float torn = tex2D(_Ripples,p*.122+rough*.035).b;
                float fracture = .54*torn+.46*lace.y;
                float lip = ridge*smoothstep(.58,.88,fracture+.45*rough.x);
                float white = .31*smoothstep(.45,.69,i.wave.z + .13*pull + rough.x)
                    + .38*lip*draw*saturate(_WindPower-.32);
                float froth = smoothstep(1.01,1.59,surge*.83 + lace.x*.4 + torn*.62 + rough.x*.48);
                float scatter = (.17+surge)*smoothstep(.65,.89,torn*.52+lace.x*.41+abs(rough.y));
                rgb = lerp(rgb,float3(.86,.93,.95),saturate(white + ringing + froth*.74 + .097*surge*lace.y + scatter*.64));
                return half4(mist(rgb,ray),1);
            }
            ENDCG
        }
    }
}
