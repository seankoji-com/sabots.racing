using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace TomTom
{
    // Objects on the water and overlay layers never enter the reflection pass.
    internal sealed class SceneArt
    {
        public const int Water = 4, Overlay = 8, Detail = 9, Fleet = 10;
        // The sails are at -10 and hide what is drawn after them. These show through the player's where it thins.
        public const int BehindSails = (int)RenderQueue.Transparent - 12;
        public Shader DepthShader => shaders["TomTom/SunDepth"];
        public readonly Regatta data;
        public readonly Transform root;
        public readonly Texture2D noise;
        public readonly Material mask, rope, wave, foam, sky, arrow;
        readonly Dictionary<(int, string, int), Material> materials = new Dictionary<(int, string, int), Material>();
        readonly Dictionary<(Material, bool), Material> translucent = new Dictionary<(Material, bool), Material>();
        readonly Dictionary<string, Shader> shaders = new Dictionary<string, Shader>();
        readonly List<Object> made = new List<Object>();

        public SceneArt(Regatta data, Transform parent, Shader[] supported)
        {
            this.data = data;
            root = parent;
            foreach (var shader in supported) shaders.Add(shader.name, shader);
            noise = Noise();
            Shader.SetGlobalTexture("_Grain", noise);
            Shader.SetGlobalTexture("_Ripples", data.ripples);
            Shader.SetGlobalTexture("_Lace", data.foam);
            Shader.SetGlobalTexture("_GroundShade", data.shade);
            Shader.SetGlobalTexture("_Clouds", data.clouds);
            mask = Material("Cockpit");
            rope = Material("Paint");
            sky = Material("Sky");
            wave = Material("River");
            foam = Material("Wake");
            arrow = Material("Signal");
            arrow.renderQueue = BehindSails;
            arrow.SetInt("_WriteDepth", 1);
        }

        public T Own<T>(T item) where T : Object
        {
            made.Add(item);
            return item;
        }

        public void Release()
        {
            foreach (var obj in made) if (obj) Object.Destroy(obj);
            made.Clear();
        }

        public Material Material(string shader)
        {
            return Own(new Material(shaders["TomTom/" + shader]) { name = shader });
        }

        public Material Surface(Part part, int entry = -1)
        {
            if (part.kind == "mask") return mask;
            int gloss = Mathf.RoundToInt(part.gloss * 10);
            int paint = part.kind == "paint" ? data.fleet[entry].hull : part.paint;
            bool skyline = part.name == "harbour-skyline";
            bool dancers = part.name == "deck-pair" || part.name == "deck-party";
            var key = (paint, skyline ? "skyline" : dancers ? "dancers" : part.kind, gloss);
            if (materials.TryGetValue(key, out var found)) return found;
            var mat = part.kind == "yacht" ? Own(new Material(data.mooring))
                : Material(part.kind == "canopy" ? "Leaves" : "Paint");
            mat.mainTexture = data.Map(paint);
            mat.SetFloat("_Gloss", part.gloss);
            if (part.kind == "paint")
            {
                if (ColorUtility.TryParseHtmlString(data.fleet[entry].colour, out Color tint))
                    mat.SetColor("_Tint", tint);
                if (ColorUtility.TryParseHtmlString(data.fleet[entry].cockpit, out Color cockpit))
                    mat.SetColor("_Cockpit", cockpit);
                mat.SetFloat("_Hull", 1);
            }
            if (dancers) mat.EnableKeyword("DECK_GUEST");
            if (part.kind == "ground") mat.SetFloat("_Terrain", 1);
            if (part.name.StartsWith("house-walls")) mat.SetFloat("_Windows", 1);
            if (part.kind == "bank" || part.kind == "ground") mat.SetFloat("_Distant", skyline ? 2 : 1);
            materials.Add(key, mat);
            return mat;
        }

        // Keep depth writes for the ordinary fleet. Only the ghost and a boat passing
        // through the lens need the transparent variant, which leaves the helm visible.
        public Material Faded(Material paint, bool beyond)
        {
            if (translucent.TryGetValue((paint, beyond), out var found)) return found;
            var mat = Own(new Material(paint) { renderQueue = beyond ? BehindSails : (int)RenderQueue.Transparent - 5 });
            mat.SetInt("_Source", (int)BlendMode.SrcAlpha);
            mat.SetInt("_Dest", (int)BlendMode.OneMinusSrcAlpha);
            mat.SetInt("_WriteDepth", 0);
            translucent.Add((paint, beyond), mat);
            return mat;
        }

        public static Transform Group(string name, Transform parent)
        {
            var group = new GameObject(name).transform;
            group.SetParent(parent, false);
            return group;
        }

        public static MeshRenderer Draw(Transform parent, Mesh mesh, Material mat, int layer = 0)
        {
            var go = Group(mesh.name, parent).gameObject;
            go.layer = layer;
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            var renderer = go.AddComponent<MeshRenderer>();
            renderer.sharedMaterial = mat;
            renderer.shadowCastingMode = ShadowCastingMode.Off;
            renderer.receiveShadows = false;
            renderer.lightProbeUsage = LightProbeUsage.Off;
            renderer.reflectionProbeUsage = ReflectionProbeUsage.Off;
            return renderer;
        }

        public Transform Prop(string id, Transform parent)
        {
            var group = Group(id, parent);
            foreach (var part in data.parts)
                if (part.name == id) Draw(group, part.mesh, Surface(part));
            return group;
        }

        // A seamless, mipmapped noise and derivative table shared by sky, water, foam and foliage.
        Texture2D Noise()
        {
            const int side = 256;
            var random = new System.Random(7000);
            var field = new float[side * side];
            var pixels = new Color32[field.Length];
            float At(int x, int y) => field[(x & 255) + ((y & 255) << 8)];
            for (int i = 0; i < field.Length; i++) field[i] = (float)random.NextDouble();
            for (int y = 0; y < side; y++) for (int x = 0; x < side; x++)
            {
                float v = At(x, y);
                float dx = At(x + 1, y) - At(x - 1, y), dy = At(x, y + 1) - At(x, y - 1);
                pixels[x + side * y] = new Color(.5f + .5f * dx, .5f + .5f * dy, v, (float)random.NextDouble());
            }
            var result = Own(new Texture2D(side, side, TextureFormat.RGBA32, true, true)
                { name = "River grain", filterMode = FilterMode.Trilinear, wrapMode = TextureWrapMode.Repeat });
            result.SetPixels32(pixels);
            result.Apply(true, true);
            return result;
        }
    }
}
