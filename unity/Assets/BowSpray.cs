using UnityEngine;

namespace TomTom
{
    // Store launch seeds in one fixed mesh. The vertex shader moves each drop on
    // its own parabola, so jumping back in a replay also rewinds the spray.
    internal sealed class BowSpray
    {
        const int Drops = 52;
        readonly Material paint;
        readonly MeshRenderer renderer;
        readonly Vector4[] bows = new Vector4[FleetFrame.MaxBoats];
        readonly Vector4[] headings = new Vector4[FleetFrame.MaxBoats];

        public BowSpray(SceneArt art)
        {
            int total = FleetFrame.MaxBoats*Drops;
            var vertices = new Vector3[total*4];
            var uv = new Vector2[total*4];
            var indices = new int[total*6];
            var random = new System.Random(7081);
            for (int i = 0; i < total; i++)
            {
                int a = i*4, j = i*6;
                var seed = new Vector3(i/Drops,(float)random.NextDouble(),(float)random.NextDouble());
                for (int k = a; k < a+4; k++) vertices[k] = seed;
                uv[a] = Vector2.zero; uv[a+1] = Vector2.right;
                uv[a+2] = Vector2.one; uv[a+3] = Vector2.up;
                indices[j] = indices[j+3] = a; indices[j+1] = a+1;
                indices[j+2] = indices[j+4] = a+2; indices[j+5] = a+3;
            }
            var mesh = art.Own(new Mesh { name = "Bow spray", vertices = vertices, uv = uv,
                triangles = indices, bounds = new Bounds(Vector3.zero,Vector3.one*7000) });
            paint = art.Material("BowSpray");
            renderer = SceneArt.Draw(art.root,mesh,paint,SceneArt.Overlay);
        }

        public void Update(FleetFrame frame, Sabot[] fleet)
        {
            renderer.enabled = frame.Preset != 2;
            if (!renderer.enabled) return;
            Vector4 contact = frame.BowWave;
            for (int i = 0; i < bows.Length; i++)
            {
                bool breaking = i == 0 && contact.z != 0 && contact.w < .51f;
                if (i >= frame.Boats || fleet[i].Ghost || (!breaking && fleet[i].Pace < .85f))
                {
                    bows[i] = Vector4.zero;
                    continue;
                }
                var hull = fleet[i].Hull;
                var p = hull.position;
                var bow = hull.forward;
                float visibility = 1-Mathf.InverseLerp(9,24,(frame.Eye-p).magnitude);
                float strength = Mathf.Clamp01((fleet[i].Pace-.85f)/2.6f);
                if (i == 0 && !frame.Preview) {
                    strength *= Mathf.Clamp(.43f + contact.x, .26f, 1.58f);
                    contact.z *= visibility;
                    // Keep the mesh live even when a wake strikes a stationary bow.
                    if (breaking) strength = Mathf.Max(.001f, strength);
                }
                strength *= visibility;
                bows[i] = new Vector4(p.x,p.y,p.z,strength);
                headings[i] = new Vector4(bow.x,bow.z,fleet[i].Pace,bow.y);
            }
            paint.SetVector("_BowContact",contact);
            paint.SetVectorArray("_Bows",bows);
            paint.SetVectorArray("_Headings",headings);
        }
    }

    // The drops an oar or a fish throws up. Each is a camera-facing speck on its own fall.
    internal sealed class Splashes
    {
        const int Drops = 180;
        struct Drop { public Vector3 at, way; public float age, life, size; }
        readonly Drop[] drops = new Drop[Drops];
        readonly Vector3[] corners = new Vector3[Drops * 4];
        readonly Color32[] colours = new Color32[Drops * 4];
        readonly Mesh mesh;
        readonly MeshRenderer renderer;
        int count;
        float last = -1;

        public Splashes(SceneArt art)
        {
            var uv = new Vector2[Drops * 4];
            var indices = new int[Drops * 6];
            for (int i = 0; i < Drops; i++)
            {
                int a = i * 4, j = i * 6;
                uv[a + 1] = Vector2.right; uv[a + 2] = Vector2.one; uv[a + 3] = Vector2.up;
                indices[j] = indices[j + 3] = a; indices[j + 1] = a + 1;
                indices[j + 2] = indices[j + 4] = a + 2; indices[j + 5] = a + 3;
            }
            mesh = art.Own(new Mesh { name = "Splashes" });
            mesh.MarkDynamic();
            mesh.vertices = corners; mesh.uv = uv; mesh.triangles = indices;
            mesh.bounds = new Bounds(Vector3.zero, Vector3.one * 7000);
            renderer = SceneArt.Draw(art.root, mesh, art.Material("Droplets"), SceneArt.Overlay);
            renderer.enabled = false;
        }

        public void Update(FleetFrame frame)
        {
            var f = frame.data;
            float dt = frame.Clock - last;
            last = frame.Clock;
            if (frame.Reset || dt < 0 || dt > .3f) { count = 0; dt = 0; }
            for (int i = count - 1; i >= 0; i--)
            {
                ref var drop = ref drops[i];
                drop.age += dt;
                if (drop.age >= drop.life) { drop = drops[--count]; continue; }
                drop.way.y -= 9.81f * dt;
                drop.at += drop.way * dt;
            }
            // A distant humpback exhales once. Use the same bounded spray
            // pool so the plume needs no particle system or extra pass.
            int visitor = FleetFrame.Visitor;
            float breath = f[visitor+6]-1.65f;
            if (f[visitor] == 3 && breath >= 0 && breath < .55f)
            {
                float yaw = f[visitor+4]*Mathf.Deg2Rad;
                var blowhole = frame.Position(visitor+1) + new Vector3(2.3f*Mathf.Sin(yaw),1.19f,2.3f*Mathf.Cos(yaw));
                int mist = Mathf.FloorToInt(dt*72+Random.value);
                for (int i=0; i<mist && count<Drops; i++)
                    drops[count++] = new Drop { at = blowhole, life = .53f + .24f*Random.value,
                        way = new Vector3(Random.Range(-1.2f,1.2f),Random.Range(5f,9f),Random.Range(-1.2f,1.2f)),
                        size = .17f+.21f*Random.value };
            }
            int hits = (int)f[FleetFrame.Hits];
            for (int h = 0; h < hits && dt > 0; h++)
            {
                int k = FleetFrame.Hits + 1 + 6 * h;
                float spray = f[k + 4];
                int more = Mathf.FloorToInt(spray * dt * (frame.Preset == 2 ? .53f : 1) + Random.value);
                float fan = Mathf.Min(1, spray / 215);
                for (int i = 0; i < more && count < Drops; i++)
                {
                    float angle = Random.value * 2 * Mathf.PI, speed = .37f + Random.value * .64f;
                    float x = Mathf.Cos(angle), z = Mathf.Sin(angle);
                    drops[count++] = new Drop { at = new Vector3(f[k] + x * .05f, f[k + 5] + .018f, f[k + 1] + z * .05f),
                        way = new Vector3(x * speed, .39f + Random.value * (.57f + spray * .008f), z * speed),
                        life = .29f + .25f * Random.value, size = (.007f + .012f * Random.value) * (1 + .78f * fan) };
                }
            }
            renderer.enabled = count > 0;
            if (count == 0) return;
            var right = frame.Look * Vector3.right;
            var up = frame.Look * Vector3.up;
            for (int i = 0; i < Drops; i++)
            {
                var drop = drops[i];
                bool alive = i < count;
                var a = alive ? right * drop.size : Vector3.zero;
                var b = alive ? up * drop.size : Vector3.zero;
                var at = alive ? drop.at : Vector3.zero;
                int c = i * 4;
                corners[c] = at - a - b; corners[c + 1] = at + a - b; corners[c + 2] = at + a + b; corners[c + 3] = at - a + b;
                byte light = alive ? (byte)(219 * (1 - Mathf.Pow(drop.age / drop.life, 1.6f))) : (byte)0;
                colours[c] = colours[c + 1] = colours[c + 2] = colours[c + 3] = new Color32(255, 255, 255, light);
            }
            mesh.SetVertices(corners);
            mesh.SetColors(colours);
        }
    }
}
