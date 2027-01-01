using UnityEngine.Rendering;
using UnityEngine;

namespace TomTom
{
    internal sealed class River
    {
        readonly SceneArt art;
        readonly Camera reflection, sun;
        readonly Transform surface;
        readonly Vector4[] waves = new Vector4[8];
        readonly Mesh fine, coarse;
        readonly Texture2D breeze;
        readonly Vector4[] hits = new Vector4[FleetFrame.MaxHits];
        readonly RenderTexture dome;
        readonly Material painter;
        readonly MeshRenderer lens;
        Vector4 painted;
        readonly byte[] gusts = new byte[FleetFrame.Grid * FleetFrame.Grid];
        float lastShadow = -1;
        RenderTexture mirror;
        public int Reflections { get; private set; }

        public River(SceneArt art)
        {
            this.art = art;
            breeze = art.Own(new Texture2D(FleetFrame.Grid,FleetFrame.Grid,TextureFormat.R8,false,true)
                { name = "Gusts and lulls", wrapMode = TextureWrapMode.Repeat, filterMode = FilterMode.Bilinear });
            art.wave.SetTexture("_Gusts",breeze);
            // The water only needs a soft, low-resolution reflection. The visible sky is live.
            painter = art.Material("SkyMap");
            dome = art.Own(new RenderTexture(512,128,0,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear)
                { name = "Painted sky", wrapModeU = TextureWrapMode.Repeat, wrapModeV = TextureWrapMode.Clamp,
                    filterMode = FilterMode.Trilinear, useMipMap = true, autoGenerateMips = true });
            dome.Create();
            Shader.SetGlobalTexture("_Dome",dome);
            // A small orthographic map follows the helm. Only the nearby dinghies
            // cast into it. The hillside and its thousands of trees stay out.
            sun = SceneArt.Group("Sun over the fleet", art.root).gameObject.AddComponent<Camera>();
            sun.enabled = false;
            sun.orthographic = true;
            sun.orthographicSize = 15;
            sun.aspect = 1;
            sun.clearFlags = CameraClearFlags.SolidColor;
            sun.backgroundColor = Color.black;
            sun.cullingMask = 1 << SceneArt.Fleet;
            sun.nearClipPlane = .1f;
            sun.farClipPlane = 64;
            sun.allowHDR = sun.allowMSAA = sun.useOcclusionCulling = false;
            sun.targetTexture = art.Own(new RenderTexture(1024,1024,16,RenderTextureFormat.ARGB32,
                RenderTextureReadWrite.Linear) { name = "Fleet shadows", filterMode = FilterMode.Point,
                    wrapMode = TextureWrapMode.Clamp });
            sun.targetTexture.Create();
            Shader.SetGlobalTexture("_SunDepth",sun.targetTexture);
            reflection = SceneArt.Group("Planar reflection", art.root).gameObject.AddComponent<Camera>();
            reflection.enabled = false;
            reflection.allowMSAA = false;
            reflection.allowHDR = false;
            reflection.useOcclusionCulling = false;
            reflection.clearFlags = CameraClearFlags.SolidColor;
            // Clear sky is transparent. The river looks it up separately,
            // so the reflection camera can skip the entire sky and lens.
            reflection.backgroundColor = new Color(.76f,.83f,.89f,0);
            fine = Grid(120);
            coarse = Grid(76);
            surface = SceneArt.Draw(art.root, fine, art.wave, SceneArt.Water).transform;
            var sky = art.Own(new Mesh { name = "Summer sky", vertices = new[] {
                new Vector3(-1,-1,-1), new Vector3(1,-1,-1), new Vector3(1,1,-1), new Vector3(-1,1,-1),
                new Vector3(-1,-1,1), new Vector3(1,-1,1), new Vector3(1,1,1), new Vector3(-1,1,1)
            }, triangles = new[] { 0,1,2,0,2,3, 5,4,7,5,7,6, 4,0,3,4,3,7, 1,5,6,1,6,2,
                                  3,2,6,3,6,7, 4,5,1,4,1,0 },
                bounds = new Bounds(Vector3.zero,Vector3.one*9000) });
            SceneArt.Draw(art.root, sky, art.sky, SceneArt.Overlay);
            lens = SceneArt.Draw(art.root, Lens(), art.Material("SunLens"), SceneArt.Overlay);
        }

        // One small mesh for the sunburst and six internal lens reflections.
        // The shader projects them along the optical axis, without a full-screen pass.
        Mesh Lens()
        {
            var ghosts = new[] {
                // Distance along the axis from the centre, radius in screen half-heights.
                new Vector2(1,.54f), new Vector2(.66f,.042f), new Vector2(.28f,.022f),
                new Vector2(-.24f,.055f), new Vector2(-.47f,.025f), new Vector2(-.86f,.126f), new Vector2(-1.16f,.24f)
            };
            var corners = new Vector3[4*ghosts.Length];
            var lenses = new Vector2[corners.Length];
            var triangles = new int[6*ghosts.Length];
            for (int i = 0; i < ghosts.Length; i++)
            {
                int a = 4*i, t = 6*i;
                for (int j = 0; j < 4; j++)
                {
                    corners[a+j] = new Vector3((j & 1)*2-1,(j & 2)-1,0);
                    lenses[a+j] = ghosts[i];
                }
                triangles[t] = a; triangles[t+1] = a+1; triangles[t+2] = a+2;
                triangles[t+3] = a+1; triangles[t+4] = a+3; triangles[t+5] = a+2;
            }
            return art.Own(new Mesh { name = "Sun through the lens", vertices = corners, uv = lenses,
                triangles = triangles, bounds = new Bounds(Vector3.zero, Vector3.one*9000) });
        }

        Mesh Grid(int half)
        {
            // Seven centimetres between samples in the cockpit view, widening out to the horizon.
            int side = half*2+1;
            float Edge(int i)
            {
                float f = Mathf.Abs((float)i/half);
                return Mathf.Sign(i) * (f * 9 + Mathf.Pow(f,4)*28 + Mathf.Pow(f,16)*1930);
            }
            var vertices = new Vector3[side*side];
            var indices = new int[(side-1)*(side-1)*6];
            int k = 0;
            for (int z = 0; z < side; z++) for (int x = 0; x < side; x++)
            {
                int a = x + side*z;
                vertices[a] = new Vector3(Edge(x-half),0,Edge(z-half));
                if (x == side-1 || z == side-1) continue;
                indices[k++] = a; indices[k++] = a+side; indices[k++] = a+1;
                indices[k++] = a+1; indices[k++] = a+side; indices[k++] = a+side+1;
            }
            return art.Own(new Mesh { name = "River", vertices = vertices, triangles = indices,
                bounds = new Bounds(Vector3.zero,new Vector3(4000,6,4000)) });
        }

        public void Update(FleetFrame frame, Camera camera, int number)
        {
            var f = frame.data;
            var eye = frame.Eye;
            Shader.SetGlobalFloat("_Clock", frame.Clock);
            Shader.SetGlobalVector("_Centre", new Vector4(eye.x,0,eye.z,0));
            for (int i = 0; i < 8; i++)
            {
                int k = 32 + i*4;
                waves[i] = new Vector4(f[k],f[k+1],f[k+2],f[k+3]);
            }
            Shader.SetGlobalVectorArray("_Waves", waves);
            float daylight = f[28];
            float lowSun = Mathf.Max(0,daylight);
            var dir = frame.Sun.normalized;
            Shader.SetGlobalVector("_Sun", new Vector4(dir.x,dir.y,dir.z,0));
            PaintSky(dir,daylight);
            var at = camera.WorldToViewportPoint(eye + dir*800);
            lens.enabled = !frame.Still && at.z > 0 && at.x > -.025f && at.x < 1.025f && at.y > -.025f && at.y < 1.025f;
            art.wave.SetFloat("_Sparkle",frame.Still ? .28f : 1);
            art.wave.SetVector("_Shutter",frame.Shutter);
            for (int i = 0; i < hits.Length; i++)
            {
                int k = FleetFrame.Hits+1+6*i;
                hits[i] = i < f[FleetFrame.Hits] ? new Vector4(f[k],f[k+1],f[k+2],f[k+3]) : Vector4.zero;
            }
            art.wave.SetVectorArray("_Hits",hits);
            art.wave.SetInt("_HitCount",(int)f[FleetFrame.Hits]);
            Shader.SetGlobalFloat("_SunShade",frame.Preset == 2 ? 0 : 1);
            if (frame.Preset != 2 && (frame.Reset || frame.Clock < lastShadow || frame.Clock-lastShadow >= 1f/31))
            {
                lastShadow = frame.Clock;
                var centre = frame.Position(FleetFrame.FirstBoat);
                sun.transform.SetPositionAndRotation(centre+dir*32,Quaternion.LookRotation(-dir));
                Shader.SetGlobalVector("_SunCentre",centre);
                Shader.SetGlobalMatrix("_SunMatrix",sun.projectionMatrix*sun.worldToCameraMatrix);
                sun.RenderWithShader(art.DepthShader,"TomCaster");
            }
            // Alpha is how strongly the sun tells against the light of the sky.
            Shader.SetGlobalVector("_Sunlight", Vector4.Lerp(new Vector4(1.04f,1,.96f,1),new Vector4(1.14f,.82f,.62f,1.45f),lowSun));
            Shader.SetGlobalVector("_Skylight", Vector4.Lerp(new Vector4(.99f,.995f,1.02f,1),new Vector4(.82f,.77f,.83f,1),lowSun));
            // As ../../src/render/world.ts and environment/sun.ts.
            Shader.SetGlobalFloat("_HazeDensity",.00075f - .00021f*lowSun - .00027f*Mathf.Max(0,-daylight));
            var motor = Vector4.zero;
            if (frame.Traffic != 0)
            {
                float heading = f[27] * Mathf.Deg2Rad;
                float stern = frame.Traffic == 3 ? 9.5f : frame.Traffic == 2 ? 4.5f : 3.5f;
                motor = new Vector4(f[25]-Mathf.Sin(heading)*stern,f[26]-Mathf.Cos(heading)*stern,Mathf.Sin(heading),Mathf.Cos(heading));
            }
            Shader.SetGlobalVector("_Motor", motor);
            float wind = (frame.Wind+180) * Mathf.Deg2Rad;
            art.wave.SetVector("_Breeze", new Vector4(Mathf.Sin(wind),Mathf.Cos(wind),0,0));
            Shader.SetGlobalVector("_Leeward", new Vector4(Mathf.Sin(wind),Mathf.Cos(wind),0,0));
            art.wave.SetFloat("_WindPower", Mathf.Clamp(frame.Speed/9,.18f,1.15f));
            int start = FleetFrame.Gusts;
            art.wave.SetFloat("_GustRange", f[start]);
            if (f[start] > 0)
            {
                art.wave.SetFloat("_GustTile",f[start+1]);
                for (int i = 0; i < gusts.Length; i++)
                    gusts[i] = (byte)Mathf.Clamp(128.5f + 127*f[start+2+i],1,255);
                breeze.SetPixelData(gusts,0);
                breeze.Apply(false,false);
            }
            var filter = surface.GetComponent<MeshFilter>();
            var choice = frame.Preset == 2 ? coarse : fine;
            if (filter.sharedMesh != choice) filter.sharedMesh = choice;
            surface.position = new Vector3(Mathf.Round(eye.x*12)/12,0,Mathf.Round(eye.z*12)/12);
            float scale = frame.Preset == 1 ? 1 : frame.Preset == 2 ? .25f : .42f;
            int w = Mathf.Max(64, Mathf.RoundToInt(camera.pixelWidth*scale));
            int h = Mathf.Max(64, Mathf.RoundToInt(camera.pixelHeight*scale));
            bool mipmaps = frame.Preset != 2;
            bool resized = !mirror || mirror.width != w || mirror.height != h || mirror.useMipMap != mipmaps;
            if (resized)
            {
                Release();
                mirror = new RenderTexture(w,h,24,RenderTextureFormat.ARGB32)
                    { name = "River reflection", wrapMode = TextureWrapMode.Clamp,
                        filterMode = mipmaps ? FilterMode.Trilinear : FilterMode.Bilinear,
                        useMipMap = mipmaps, autoGenerateMips = mipmaps };
                mirror.Create();
                reflection.targetTexture = mirror;
                art.wave.SetTexture("_Mirror",mirror);
                lens.sharedMaterial.SetTexture("_Mirror",mirror);
                // Fast keeps just the base image for both reflections and lens occlusion.
                art.wave.SetFloat("_MirrorMips",mipmaps ? 1 : 0);
                lens.sharedMaterial.SetFloat("_MirrorMips",mipmaps ? 1 : 0);
            }
            if (frame.Preset == 2 && !resized && !frame.Reset && (number & 1) != 0) return;
            reflection.cullingMask = (1 << 0) | (1 << SceneArt.Fleet) | (frame.Preset == 1 ? 1 << SceneArt.Detail : 0);
            reflection.transform.position = new Vector3(eye.x,-eye.y,eye.z);
            reflection.worldToCameraMatrix = camera.worldToCameraMatrix * Matrix4x4.Scale(new Vector3(1,-1,1));
            reflection.projectionMatrix = camera.projectionMatrix;
            reflection.Render();
            Reflections++;
        }

        // Fit the two ends of the haze gradient analytically. The old
        // ReadPixels here forced the CPU to wait on the graphics card.
        void PaintSky(Vector3 dir, float daylight)
        {
            float dawn = Mathf.Max(0,-daylight), gold = Mathf.Max(0,daylight);
            Shader.SetGlobalVector("_Hour",new Vector4(dawn,1-dawn-gold,gold,.66f-.11f*dawn+.10f*gold));
            var bearing = new Vector2(dir.x,dir.z).normalized;
            Shader.SetGlobalVector("_SunBearing",bearing);
            float low = 1 - Mathf.SmoothStep(0,1,Mathf.InverseLerp(.055f,.82f,dir.y));
            var away = Vector4.Lerp(new Vector4(.766f,.832f,.894f,1),new Vector4(.821f,.712f,.662f,1),gold);
            var warm = Vector4.Lerp(new Vector4(.12f,.092f,.053f,0),new Vector4(.16f,.125f,.043f,0),gold);
            Shader.SetGlobalVector("_Horizon",away);
            Shader.SetGlobalVector("_HorizonGlow",warm*(.18f+.82f*low));
            // A change smaller than a blurred texel of reflected cloud can
            // wait. The disk, glitter path, shadows and sunlight move every frame.
            var look = new Vector4(dir.x,dir.y,dir.z,daylight);
            if ((look-painted).sqrMagnitude < .0011f && dome.IsCreated()) return;
            painted = look;
            Graphics.Blit(null,dome,painter);
        }

        public void Release()
        {
            if (!mirror) return;
            // The child camera can be destroyed before the chase camera on quit.
            if (reflection) reflection.targetTexture = null;
            mirror.Release();
            Object.Destroy(mirror);
            mirror = null;
        }
    }

    // One reusable strip mesh carries the wake history of the entire fleet.
    internal sealed class Wakes
    {
        const int Steps = 38;
        readonly Vector3[,] trail = new Vector3[FleetFrame.MaxBoats, Steps];
        readonly int[] count = new int[FleetFrame.MaxBoats];
        readonly Vector3[] course = new Vector3[Steps], across = new Vector3[Steps];
        readonly float[] ripple = new float[Steps];
        readonly Plane[] frustum = new Plane[6];
        readonly Mesh mesh;
        // Nine shadow pairs, two bow strips and three history strips per boat.
        const int Capacity = FleetFrame.MaxBoats * (9 + 2*13 + 3*Steps);
        struct Vertex
        {
            public Vector3 position;
            public Color32 colour;
            public Vector2 uv;
        }
        readonly Vertex[] vertices = new Vertex[2*Capacity];
        readonly ushort[] triangles = new ushort[6*Capacity];
        int used, indices;
        float nextSample;
        static readonly Color White = new Color(.91f,.98f,1);
        static readonly Color Shadow = new Color(.014f,.075f,.072f);

        public Wakes(SceneArt art)
        {
            mesh = art.Own(new Mesh { name = "Wake ribbons" });
            mesh.MarkDynamic();
            mesh.SetVertexBufferParams(vertices.Length,
                new VertexAttributeDescriptor(VertexAttribute.Position),
                new VertexAttributeDescriptor(VertexAttribute.Color,VertexAttributeFormat.UNorm8,4),
                new VertexAttributeDescriptor(VertexAttribute.TexCoord0,VertexAttributeFormat.Float32,2));
            mesh.SetIndexBufferParams(triangles.Length,IndexFormat.UInt16);
            mesh.subMeshCount = 1;
            SceneArt.Draw(art.root,mesh,art.foam,SceneArt.Overlay);
        }

        void Pair(Vector3 left, Vector3 right, float u, Color c)
        {
            int a = used;
            Color32 dye = c;
            vertices[used++] = new Vertex { position = left, colour = dye, uv = new Vector2(0,u) };
            vertices[used++] = new Vertex { position = right, colour = dye, uv = new Vector2(1,u) };
            if (u <= 0) return;
            triangles[indices++] = (ushort)(a-2);
            triangles[indices++] = (ushort)(a-1);
            triangles[indices++] = (ushort)a;
            triangles[indices++] = (ushort)a;
            triangles[indices++] = (ushort)(a-1);
            triangles[indices++] = (ushort)(a+1);
        }

        public void Update(FleetFrame frame, Sabot[] boats, Camera lens)
        {
            GeometryUtility.CalculateFrustumPlanes(lens,frustum);
            for(int j=0;j<Steps;j++) ripple[j] = .034f*Mathf.Sin(63*(j/(float)(Steps-1))+frame.Clock*4);
            bool note = frame.Clock >= nextSample || frame.Reset;
            if (note) nextSample = frame.Clock + .081f;
            used = indices = 0;
            for (int i = 0; i < frame.Boats; i++)
            {
                var boat = boats[i];
                if (boat.Ghost) continue;
                var hull = boat.Hull;
                var pos = hull.position; pos.y = 0;
                if (frame.Reset || (trail[i,0]-pos).sqrMagnitude > 6) count[i] = 0;
                if (note)
                {
                    int n = count[i] = Mathf.Min(Steps,count[i]+1);
                    for (int j = n-1; j >= 1; j--) trail[i,j] = trail[i,j-1];
                }
                trail[i,0] = pos;
                // Wake ribbons only enter the main lens. Preserve the history
                // across camera turns, even when every point is out of view.
                var area = new Bounds(pos, Vector3.zero);
                for (int j=1;j<count[i];j++) area.Encapsulate(trail[i,j]);
                // 2.69 m spread, .77 m width, .72 m aft and wave displacement.
                area.Expand(new Vector3(10,4,10));
                if (!GeometryUtility.TestPlanesAABB(frustum,area)) continue;
                var bow = hull.forward; bow.y = 0; bow.Normalize();
                var side = Vector3.Cross(Vector3.up,bow);
                float speed = Mathf.Clamp01(boat.Pace/2.65f);
                for (int j = 0; j <= 8; j++)
                {
                    float u = j/8f;
                    Vector3 centre = pos + (1.48f-3.1f*u)*bow;
                    var sh = Shadow; sh.a = .57f*Mathf.Sin(Mathf.PI*u);
                    Pair(centre-side*1.06f, centre+side*1.06f, u, sh);
                }
                if (speed < .02f) continue;
                // The port, starboard and rudder strips share a tangent.
                for (int j=0;j<count[i];j++)
                {
                    var forward = j == 0 ? bow : (trail[i,j-1]-trail[i,j]).normalized;
                    if (forward.sqrMagnitude < .5f) forward = bow;
                    course[j] = forward;
                    across[j] = Vector3.Cross(Vector3.up,forward);
                }
                for (int sign = -1; sign <= 1; sign += 2)
                {
                    var normal = side*sign;
                    for (int j = 0; j <= 12; j++)
                    {
                        float u = j/12f;
                        var centre = pos+bow*(1.12f-2.03f*u)+normal*(.12f+.56f*Mathf.Sin(2.05f*u));
                        float width = .09f + u*.23f;
                        var froth = White; froth.a = (.1f+.55f*speed)*Mathf.Sin(Mathf.PI*u);
                        Pair(centre-normal*width,centre+normal*width,u,froth);
                    }
                    for (int j = 0; j < count[i]; j++)
                    {
                        float u = j/(float)(Steps-1);
                        Vector3 old = trail[i,j];
                        Vector3 heading = course[j];
                        var axis = across[j]*sign;
                        var centre = old - .72f*heading + axis*(.52f + 2.17f*u*speed);
                        float width = .16f+u*.61f;
                        var froth = White; froth.a = .85f*speed*(1-u)*(1-.24f*u);
                        Pair(centre-axis*width, centre+axis*width,u,froth);
                    }
                }
                // Propagate the narrow, aerated rudder wake between the two bow waves.
                for (int j = 0; j < count[i]; j++)
                {
                    float u = j/(float)(Steps-1);
                    var axis = across[j];
                    var centre = trail[i,j] - 1.16f*course[j] + axis*ripple[j];
                    float width = .11f+u*.47f;
                    var foam = White; foam.a = .55f*speed*(1-u)*(1-u);
                    Pair(centre-axis*width,centre+axis*width,u,foam);
                }
            }
            // Keep storage resident across frames. Only upload the active prefix.
            mesh.SetVertexBufferData(vertices,0,0,used);
            mesh.SetIndexBufferData(triangles,0,0,indices);
            mesh.SetSubMesh(0,new SubMeshDescriptor(0,indices));
            mesh.bounds = mesh.GetSubMesh(0).bounds;
        }
    }
}
