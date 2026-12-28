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
            for (int i = 0; i < bows.Length; i++)
            {
                if (i >= frame.Boats || fleet[i].Ghost || fleet[i].Pace < .85f)
                {
                    bows[i] = Vector4.zero;
                    continue;
                }
                var hull = fleet[i].Hull;
                var p = hull.position;
                var bow = hull.forward;
                float strength = Mathf.Clamp01((fleet[i].Pace-.85f)/2.6f);
                strength *= 1-Mathf.InverseLerp(9,24,(frame.Eye-p).magnitude);
                bows[i] = new Vector4(p.x,p.y,p.z,strength);
                headings[i] = new Vector4(bow.x,bow.z,fleet[i].Pace,bow.y);
            }
            paint.SetVectorArray("_Bows",bows);
            paint.SetVectorArray("_Headings",headings);
        }
    }
}
