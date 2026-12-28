using System.Collections.Generic;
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
            reflection.backgroundColor = new Color(.76f,.83f,.89f);
            fine = Grid(120);
            coarse = Grid(76);
            surface = SceneArt.Draw(art.root, fine, art.wave, SceneArt.Water).transform;
            var sky = art.Own(new Mesh { name = "Summer sky", vertices = new[] {
                new Vector3(-1,-1,-1), new Vector3(1,-1,-1), new Vector3(1,1,-1), new Vector3(-1,1,-1),
                new Vector3(-1,-1,1), new Vector3(1,-1,1), new Vector3(1,1,1), new Vector3(-1,1,1)
            }, triangles = new[] { 0,1,2,0,2,3, 5,4,7,5,7,6, 4,0,3,4,3,7, 1,5,6,1,6,2,
                                  3,2,6,3,6,7, 4,5,1,4,1,0 },
                bounds = new Bounds(Vector3.zero,Vector3.one*9000) });
            SceneArt.Draw(art.root, sky, art.sky);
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
            float lowSun = Mathf.Abs(daylight);
            var dir = new Vector3(-.59f + Mathf.Max(0,-daylight)*1.41f,.81f-lowSun*.49f,.065f-daylight*.37f).normalized;
            Shader.SetGlobalVector("_Sun", new Vector4(dir.x,dir.y,dir.z,0));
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
            Shader.SetGlobalColor("_Sunlight", Color.Lerp(new Color(1.04f,1,.96f),new Color(1.14f,.82f,.62f),lowSun));
            Shader.SetGlobalColor("_Horizon", Color.Lerp(new Color(.78f,.83f,.89f),new Color(1,.79f,.65f),lowSun));
            Shader.SetGlobalColor("_Zenith", Color.Lerp(new Color(.18f,.42f,.72f),new Color(.21f,.35f,.57f),lowSun));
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
            bool resized = !mirror || mirror.width != w || mirror.height != h;
            if (resized)
            {
                Release();
                mirror = new RenderTexture(w,h,24,RenderTextureFormat.ARGB32)
                    { name = "River reflection", wrapMode = TextureWrapMode.Clamp, filterMode = FilterMode.Trilinear,
                        useMipMap = frame.Preset != 2, autoGenerateMips = frame.Preset != 2 };
                mirror.Create();
                reflection.targetTexture = mirror;
                art.wave.SetTexture("_Mirror",mirror);
            }
            if (frame.Preset == 2 && !resized && !frame.Reset && (number & 1) != 0) return;
            reflection.cullingMask = (1 << 0) | (1 << SceneArt.Fleet) | (frame.Preset == 1 ? 1 << SceneArt.Detail : 0);
            reflection.transform.position = new Vector3(eye.x,-eye.y,eye.z);
            reflection.worldToCameraMatrix = camera.worldToCameraMatrix * Matrix4x4.Scale(new Vector3(1,-1,1));
            reflection.projectionMatrix = camera.projectionMatrix;
            reflection.Render();
            Reflections++;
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
        readonly Mesh mesh;
        readonly List<Vector3> vertices = new List<Vector3>(12000);
        readonly List<Vector2> uv = new List<Vector2>(12000);
        readonly List<Color32> colours = new List<Color32>(12000);
        readonly List<int> triangles = new List<int>(32000);
        float nextSample;
        static readonly Color White = new Color(.91f,.98f,1);
        static readonly Color Shadow = new Color(.014f,.075f,.072f);

        public Wakes(SceneArt art)
        {
            mesh = art.Own(new Mesh { name = "Wake ribbons" });
            mesh.MarkDynamic();
            SceneArt.Draw(art.root,mesh,art.foam,SceneArt.Overlay);
        }

        void Pair(Vector3 left, Vector3 right, float u, Color c)
        {
            int a = vertices.Count;
            vertices.Add(left); vertices.Add(right);
            uv.Add(new Vector2(0,u)); uv.Add(new Vector2(1,u));
            colours.Add(c); colours.Add(c);
            if (u <= 0) return;
            triangles.Add(a-2); triangles.Add(a-1); triangles.Add(a);
            triangles.Add(a); triangles.Add(a-1); triangles.Add(a+1);
        }

        public void Update(FleetFrame frame, Sabot[] boats)
        {
            bool note = frame.Clock >= nextSample || frame.Reset;
            if (note) nextSample = frame.Clock + .081f;
            vertices.Clear(); triangles.Clear(); uv.Clear(); colours.Clear();
            for (int i = 0; i < frame.Boats; i++)
            {
                var boat = boats[i];
                if (boat.Ghost) continue;
                var hull = boat.Hull;
                var pos = hull.position; pos.y = 0;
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
                if (frame.Reset || (trail[i,0]-pos).sqrMagnitude > 6) count[i] = 0;
                if (note)
                {
                    int n = count[i] = Mathf.Min(Steps,count[i]+1);
                    for (int j = n-1; j >= 1; j--) trail[i,j] = trail[i,j-1];
                }
                trail[i,0] = pos;
                if (speed < .02f) continue;
                for (int sign = -1; sign <= 1; sign += 2)
                {
                    var normal = side*sign;
                    for (int j = 0; j <= 12; j++)
                    {
                        float u = j/12f;
                        var centre = pos+bow*(1.12f-2.03f*u)+normal*(.12f+.56f*Mathf.Sin(2.05f*u));
                        float width = .09f + u*.23f;
                        var froth = White; froth.a = (.17f+.72f*speed)*Mathf.Sin(Mathf.PI*u);
                        Pair(centre-normal*width,centre+normal*width,u,froth);
                    }
                    for (int j = 0; j < count[i]; j++)
                    {
                        float u = j/(float)(Steps-1);
                        Vector3 old = trail[i,j];
                        Vector3 heading = j == 0 ? bow : (trail[i,j-1]-old).normalized;
                        if (heading.sqrMagnitude < .5f) heading = bow;
                        var axis = Vector3.Cross(Vector3.up,heading)*sign;
                        var centre = old - .72f*heading + axis*(.52f + 2.17f*u*speed);
                        float width = .16f+u*.61f;
                        var froth = White; froth.a = Mathf.Clamp01(1.58f*speed)*(1-u)*(1-.24f*u);
                        Pair(centre-axis*width, centre+axis*width,u,froth);
                    }
                }
                // Propagate the narrow, aerated rudder wake between the two bow waves.
                for (int j = 0; j < count[i]; j++)
                {
                    float u = j/(float)(Steps-1);
                    var heading = j == 0 ? bow : (trail[i,j-1]-trail[i,j]).normalized;
                    if (heading.sqrMagnitude < .5f) heading = bow;
                    var axis = Vector3.Cross(Vector3.up,heading);
                    var centre = trail[i,j] - 1.16f*heading + axis*(.034f*Mathf.Sin(63*u+frame.Clock*4));
                    float width = .11f+u*.47f;
                    var foam = White; foam.a = .72f*speed*(1-u)*(1-u);
                    Pair(centre-axis*width,centre+axis*width,u,foam);
                }
            }
            mesh.Clear(false);
            mesh.SetVertices(vertices); mesh.SetColors(colours); mesh.SetUVs(0,uv);
            mesh.SetTriangles(triangles,0);
        }
    }
}
