using UnityEngine;

namespace TomTom
{
    // The gulls overhead, the leaping mullet and the moon jellies. The page works out where they all are.
    internal sealed class Wildlife
    {
        static readonly int Ribs = Shader.PropertyToID("_Ribs"), Opacity = Shader.PropertyToID("_Opacity");
        readonly Transform fish, dolphin, furSeal, humpback;
        readonly Material skin, fur;
        readonly Material scales, feathers, beyond;
        readonly Mesh pelican, tern, fox, osprey, carrying;
        readonly MeshFilter[] bodies = new MeshFilter[FleetFrame.Birds];
        int formation;
        readonly MeshRenderer[] gulls = new MeshRenderer[FleetFrame.Birds];
        readonly Transform[] jellies = new Transform[FleetFrame.MaxJellies];
        readonly Vector4[] ribs = new Vector4[FleetFrame.Ribs];
        readonly MaterialPropertyBlock beat = new MaterialPropertyBlock();

        public Wildlife(SceneArt art)
        {
            var group = SceneArt.Group("Wildlife", art.root);
            var cetacean = art.data.Find("dolphin");
            var swimmer = art.data.Find("fur-seal");
            var whale = art.data.Find("humpback");
            humpback = SceneArt.Draw(group, whale.mesh, art.Surface(whale)).transform;
            skin = art.Own(new Material(art.Surface(cetacean)));
            fur = art.Own(new Material(art.Surface(swimmer)));
            dolphin = SceneArt.Draw(group, cetacean.mesh, skin).transform;
            furSeal = SceneArt.Draw(group, swimmer.mesh, fur).transform;
            var mullet = art.data.Find("mullet");
            scales = art.Own(new Material(art.Surface(mullet)));
            skin.EnableKeyword("SWIMMING");
            fur.EnableKeyword("SWIMMING");
            scales.EnableKeyword("SWIMMING");
            fish = SceneArt.Draw(group, mullet.mesh, scales).transform;
            var gull = art.data.Find("gull").mesh;
            pelican = art.data.Find("pelican").mesh;
            tern = art.data.Find("tern").mesh;
            osprey = art.data.Find("osprey").mesh;
            carrying = art.data.Find("catch").mesh;
            fox = art.data.Find("flying-fox").mesh;
            foreach (var bird in new[] { gull, pelican, tern, fox, osprey, carrying })
                bird.bounds = new Bounds(Vector3.zero, Vector3.one * 1.8f);
            feathers = art.Material("Gull");
            beyond = art.Material("Gull");
            beyond.renderQueue = SceneArt.BehindSails;
            for (int i = 0; i < gulls.Length; i++)
            {
                gulls[i] = SceneArt.Draw(group, gull, feathers, SceneArt.Overlay);
                bodies[i] = gulls[i].GetComponent<MeshFilter>();
            }
            var jelly = art.data.Find("jelly").mesh;
            var bell = art.Material("Jellyfish");
            for (int i = 0; i < jellies.Length; i++) jellies[i] = SceneArt.Draw(group, jelly, bell, SceneArt.Overlay).transform;
        }

        static void Show(Component item, bool show)
        {
            if (item.gameObject.activeSelf != show) item.gameObject.SetActive(show);
        }

        public void Update(FleetFrame frame)
        {
            var f = frame.data;
            int k = FleetFrame.Visitor;
            Show(dolphin, f[k] == 1);
            Show(furSeal, f[k] == 2);
            Show(humpback, f[k] == 3);
            if (f[k] == 3)
                humpback.SetPositionAndRotation(frame.Position(k+1),Quaternion.Euler(f[k+5],f[k+4],0));
            else if (f[k] != 0)
            {
                bool leap = f[k] == 1;
                float beat = f[k+6] * (leap ? 11 : 8);
                (leap ? dolphin : furSeal).SetPositionAndRotation(frame.Position(k+1),
                    Quaternion.Euler(f[k+5], f[k+4], 6*Mathf.Sin(beat*.5f)));
                (leap ? skin : fur).SetVector("_Swim", new Vector4(0,0,
                    leap ? .19f*Mathf.Sin(beat) : 0, leap ? 0 : .11f*Mathf.Sin(beat)));
            }
            k = FleetFrame.Fish;
            Show(fish, f[k] > 0);
            if (f[k] > 0)
            {
                fish.SetPositionAndRotation(frame.Position(k + 1), frame.Rotation(k + 4));
                scales.SetVector("_Swim", new Vector4(f[k + 8], f[k + 9], 0, 0));
            }
            bool flying = f[FleetFrame.Flock] > 0;
            bool dusk = f[FleetFrame.Flock] == 2;
            if (flying && formation != f[FleetFrame.Flock])
            {
                formation = (int)f[FleetFrame.Flock];
                for (int i = 2; i < bodies.Length; i++)
                {
                    if (i == 5 && formation >= 3)
                    {
                        bodies[i].sharedMesh = formation == 4 ? carrying : osprey;
                        bodies[i].transform.localScale = Vector3.one * 1.22f;
                        continue;
                    }
                    bodies[i].sharedMesh = dusk ? fox : i == 2 ? pelican : tern;
                    bodies[i].transform.localScale = Vector3.one * (dusk ? 1.02f : i == 2 ? 2.15f : .94f);
                }
            }
            float player = (frame.Position(FleetFrame.FirstBoat) - frame.Eye).sqrMagnitude;
            for (int i = 0; i < gulls.Length; i++)
            {
                k = FleetFrame.Flock + 1 + i * FleetFrame.Bird;
                bool show = flying && f[k + 7] > 0;
                Show(gulls[i], show);
                if (!show) continue;
                gulls[i].transform.SetPositionAndRotation(frame.Position(k), frame.Rotation(k + 3));
                gulls[i].sharedMaterial = (frame.Position(k) - frame.Eye).sqrMagnitude > player ? beyond : feathers;
                for (int j = 0; j < ribs.Length; j++)
                {
                    int n = k + 8 + 4 * j;
                    ribs[j] = new Vector4(f[n], f[n + 1], f[n + 2], f[n + 3]);
                }
                beat.SetVectorArray(Ribs, ribs);
                beat.SetFloat(Opacity, f[k + 7]);
                gulls[i].SetPropertyBlock(beat);
            }
            for (int i = 0; i < jellies.Length; i++)
            {
                bool show = i < (int)f[FleetFrame.Jellies];
                Show(jellies[i], show);
                if (!show) continue;
                k = FleetFrame.Jellies + 1 + 12 * i;
                // The columns are the bell's own axes, turned and squeezed.
                var x = new Vector3(f[k], f[k + 4], f[k + 8]);
                var y = new Vector3(f[k + 1], f[k + 5], f[k + 9]);
                var z = new Vector3(f[k + 2], f[k + 6], f[k + 10]);
                jellies[i].SetPositionAndRotation(new Vector3(f[k + 3], f[k + 7], f[k + 11]), Quaternion.LookRotation(z, y));
                jellies[i].localScale = new Vector3(x.magnitude, y.magnitude, z.magnitude);
            }
        }
    }

    // Two quads and their crews. The page solves every arm and leg for the oars and sends each part's place on the river.
    internal sealed class Quads
    {
        static readonly int Bones = Shader.PropertyToID("_Joints"), Dyes = Shader.PropertyToID("_Dyes");

        sealed class Rower
        {
            public MeshRenderer[] parts;
            public readonly MaterialPropertyBlock look = new MaterialPropertyBlock();
        }

        readonly Transform[] shells = new Transform[FleetFrame.Lanes];
        readonly Rower[] rowers = new Rower[FleetFrame.Lanes * FleetFrame.Crew];
        readonly Vector4[] joints = new Vector4[FleetFrame.Joints * 3];

        static Color Dye(string hex) => ColorUtility.TryParseHtmlString(hex, out var colour) ? colour : Color.white;

        public Quads(SceneArt art)
        {
            var skin = art.Material("Rower");
            var wet = art.Material("Rower");
            // Only where the eye looks through the water at the blade under it.
            wet.renderQueue = (int)UnityEngine.Rendering.RenderQueue.Transparent - 28;
            wet.SetInt("_Under", 1);
            wet.SetInt("_Source", (int)UnityEngine.Rendering.BlendMode.SrcAlpha);
            wet.SetInt("_Dest", (int)UnityEngine.Rendering.BlendMode.OneMinusSrcAlpha);
            wet.SetInt("_WriteDepth", 0);
            wet.SetInt("_Depth", (int)UnityEngine.Rendering.CompareFunction.Greater);
            wet.SetInt("_Where", (int)UnityEngine.Rendering.CompareFunction.Equal);
            var names = new[] { "rower-trunk", "rower", "rower-oars" };
            foreach (var name in names) art.data.Find(name).mesh.bounds = new Bounds(Vector3.zero, new Vector3(9, 4, 15));
            for (int lane = 0; lane < shells.Length; lane++)
            {
                var shell = shells[lane] = art.Prop("quad" + lane, art.root);
                var dyes = 9 * lane;
                for (int seat = 0; seat < FleetFrame.Crew; seat++)
                {
                    var rower = rowers[lane * FleetFrame.Crew + seat] = new Rower { parts = new MeshRenderer[names.Length] };
                    var hair = 2 * Dye(art.data.dyes[dyes + 2 + 2 * seat]);
                    rower.look.SetVectorArray(Dyes, new[] { Vector4.one, (Vector4)Dye(art.data.dyes[dyes]),
                        (Vector4)Dye(art.data.dyes[dyes + 1 + 2 * seat]), new Vector4(hair.r, hair.g, hair.b, 1) });
                    for (int i = 0; i < names.Length; i++)
                        rower.parts[i] = SceneArt.Draw(shell, art.data.Find(names[i]).mesh, i == 2 ? wet : skin,
                            i == 0 ? 0 : i == 1 ? SceneArt.Detail : SceneArt.Overlay);
                }
            }
        }

        public void Update(FleetFrame frame)
        {
            var f = frame.data;
            for (int lane = 0; lane < shells.Length; lane++)
            {
                int k = FleetFrame.Quads + lane * FleetFrame.Quad;
                bool show = f[k] > 0;
                var shell = shells[lane];
                if (shell.gameObject.activeSelf != show) shell.gameObject.SetActive(show);
                if (!show) continue;
                shell.SetPositionAndRotation(frame.Position(k + 1), frame.Rotation(k + 4));
                bool close = (frame.Position(k + 1) - frame.Eye).sqrMagnitude < 33 * 33;
                for (int seat = 0; seat < FleetFrame.Crew; seat++)
                {
                    var rower = rowers[lane * FleetFrame.Crew + seat];
                    int first = k + 8 + seat * FleetFrame.Joints * 12;
                    for (int i = 0; i < joints.Length; i++)
                        joints[i] = new Vector4(f[first + 4 * i], f[first + 4 * i + 1], f[first + 4 * i + 2], f[first + 4 * i + 3]);
                    rower.look.SetVectorArray(Bones, joints);
                    foreach (var part in rower.parts) part.SetPropertyBlock(rower.look);
                    rower.parts[2].enabled = close;
                }
            }
        }
    }
}
