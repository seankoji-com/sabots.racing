using UnityEngine;

namespace TomTom
{
    // A single mesh for the streaks over the river. All four corners of a wisp
    // carry its centre. The vertex shader expands it in the camera-facing plane.
    internal sealed class Breeze
    {
        const int Count = FleetFrame.MaxArrows;
        readonly Mesh mesh;
        readonly MeshRenderer renderer;
        readonly Material paint;
        readonly Vector3[] centres = new Vector3[Count * 4];
        readonly Vector3[] wisps = new Vector3[Count * 4];

        public Breeze(SceneArt art)
        {
            var uv = new Vector2[Count * 4];
            var indices = new int[Count * 6];
            for (int i = 0; i < Count; i++)
            {
                int a = 4*i, b = 6*i;
                uv[a] = Vector2.zero; uv[a+1] = Vector2.right;
                uv[a+2] = Vector2.one; uv[a+3] = Vector2.up;
                indices[b] = indices[b+3] = a; indices[b+1] = a+1;
                indices[b+2] = indices[b+4] = a+2; indices[b+5] = a+3;
            }
            mesh = art.Own(new Mesh { name = "Wind", vertices = centres, uv = uv, triangles = indices });
            mesh.MarkDynamic();
            paint = art.Material("Breeze");
            renderer = SceneArt.Draw(art.root, mesh, paint, SceneArt.Overlay);
        }

        public void Update(FleetFrame frame)
        {
            var f = frame.data;
            int count = (int)f[FleetFrame.WindCount];
            renderer.enabled = count != 0;
            if (count == 0) return;
            float angle = (frame.Wind+180)*Mathf.Deg2Rad;
            paint.SetVector("_Toward", new Vector4(Mathf.Sin(angle),0,Mathf.Cos(angle),0));
            for (int i = 0; i < Count; i++)
            {
                int k = FleetFrame.WindCount+1+6*i;
                Vector3 centre = i >= count ? Vector3.zero : new Vector3(f[k], f[k+2], f[k+1]);
                Vector3 wisp = i >= count ? Vector3.zero : new Vector3(f[k+3], f[k+4], f[k+5]);
                for (int j = 4*i; j < 4*i+4; j++) { centres[j] = centre; wisps[j] = wisp; }
            }
            mesh.vertices = centres;
            mesh.SetUVs(1,wisps);
            mesh.bounds = new Bounds(frame.Eye,Vector3.one*500);
        }
    }
}
