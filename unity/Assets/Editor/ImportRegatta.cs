using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

namespace TomTom
{
    // The binary pack is an intermediate product of tools/unity/bake.mjs. Only Unity
    // meshes and textures are shipped. No file parsing or geometry conversion at launch.
    internal static class ImportRegatta
    {
        private const string Source = "../.artifacts/unity-port/regatta.bin";
        private const string Target = "Assets/Generated/Regatta.asset";
        private const int Version = 7;

#pragma warning disable CS0649 // JsonUtility fills the manifest fields.
        [Serializable] class Manifest
        {
            public int version, size, ripples, foam, shade, clouds, farOffset, farCount;
            public string[] dyes;
            public Geometry[] meshes;
            public Paint[] maps;
            public Livery[] fleet;
        }
        [Serializable] class Geometry
        {
            public string name, kind;
            public int paint, offset, vertices, indices, instances;
            public float gloss;
        }
        [Serializable] class Paint
        {
            public string name;
            public int offset, length, width, height;
        }
#pragma warning restore CS0649

        public static Regatta Load()
        {
            if (!File.Exists(Source)) throw new FileNotFoundException("Run node tools/unity/bake.mjs first", Source);
            var existing = AssetDatabase.LoadAssetAtPath<Regatta>(Target);
            if (existing && existing.version == Version && existing.mooring &&
                File.GetLastWriteTimeUtc(Target) > File.GetLastWriteTimeUtc(Source) &&
                File.GetLastWriteTimeUtc(Target) > File.GetLastWriteTimeUtc("Assets/Editor/ImportRegatta.cs")) return existing;

            using var reader = new BinaryReader(File.OpenRead(Source));
            int length = reader.ReadInt32();
            if (length < 8 || length > 2000000) throw new InvalidDataException("Invalid regatta header");
            var catalog = JsonUtility.FromJson<Manifest>(Encoding.UTF8.GetString(reader.ReadBytes(length)));
            long start = reader.BaseStream.Position;
            if (catalog.version != Version || catalog.size != reader.BaseStream.Length - start || catalog.fleet.Length != 21)
                throw new InvalidDataException("Expected the complete 21-boat Lane Cove regatta");
            if (!AssetDatabase.IsValidFolder("Assets/Generated")) AssetDatabase.CreateFolder("Assets", "Generated");
            var regatta = ScriptableObject.CreateInstance<Regatta>();
            regatta.name = "Lane Cove";
            regatta.version = Version;
            regatta.fleet = catalog.fleet;
            regatta.maps = new Texture2D[catalog.maps.Length];
            AssetDatabase.CreateAsset(regatta, Target);
            try
            {
                for (int i = 0; i < regatta.maps.Length; i++)
                {
                    var item = catalog.maps[i];
                    reader.BaseStream.Position = start + item.offset;
                    if (item.width > 0)
                    {
                        var field = new Texture2D(item.width, item.height, TextureFormat.RGBA32, true, true)
                            { name = item.name, wrapMode = TextureWrapMode.Repeat, filterMode = FilterMode.Trilinear, anisoLevel = 2 };
                        field.SetPixelData(reader.ReadBytes(item.length), 0);
                        field.Apply(true, true);
                        regatta.maps[i] = field;
                        AssetDatabase.AddObjectToAsset(field, regatta);
                        continue;
                    }
                    var texture = new Texture2D(2, 2, TextureFormat.RGBA32, true) {
                        name = item.name, wrapMode = TextureWrapMode.Clamp,
                        anisoLevel = 4, filterMode = FilterMode.Trilinear
                    };
                    if (i == catalog.clouds) texture.wrapModeU = TextureWrapMode.Repeat;
                    if (!texture.LoadImage(reader.ReadBytes(item.length)))
                        throw new InvalidDataException("Invalid map " + item.name);
                    // An A14 cannot sample DXT5, and Unity will not write it to an iOS player.
                    // ASTC 4×4 uses the same eight bits per pixel.
#if UNITY_IOS
                    const TextureFormat packed = TextureFormat.ASTC_4x4;
#else
                    const TextureFormat packed = TextureFormat.DXT5;
#endif
                    if (Mathf.IsPowerOfTwo(texture.width) && Mathf.IsPowerOfTwo(texture.height))
                        EditorUtility.CompressTexture(texture, packed, TextureCompressionQuality.Normal);
                    texture.Apply(false, true);
                    regatta.maps[i] = texture;
                    AssetDatabase.AddObjectToAsset(texture, regatta);
                }

                regatta.ripples = regatta.maps[catalog.ripples];
                regatta.foam = regatta.maps[catalog.foam];
                regatta.shade = regatta.maps[catalog.shade];
                regatta.clouds = regatta.maps[catalog.clouds];
                regatta.dyes = catalog.dyes;
                // A referenced material also retains the instancing shader variant in players.
                regatta.mooring = new Material(Shader.Find("TomTom/Paint"))
                    { name = "Moored boats", enableInstancing = true };
                AssetDatabase.AddObjectToAsset(regatta.mooring,regatta);
                var parts = new List<Part>();
                var poses = new Dictionary<string, Mesh>();
                foreach (var item in catalog.meshes)
                {
                    reader.BaseStream.Position = start + item.offset;
                    var mesh = ReadMesh(reader, item);
                    if (item.kind == "sailor")
                    {
                        int split = item.name.IndexOf('-');
                        if (split < 0) poses[item.name] = mesh;
                        else
                        {
                            // Keep the posed vertex positions in spare UV sets for the vertex shader.
                            var body = poses[item.name.Substring(0, split)];
                            if (body.vertexCount != mesh.vertexCount) throw new InvalidDataException("Pose mismatch");
                            int channel = item.name.EndsWith("-hike") ? 1 : 2;
                            body.SetUVs(channel, mesh.vertices);
                            var bounds = body.bounds;
                            bounds.Encapsulate(mesh.bounds);
                            body.bounds = bounds;
                            UnityEngine.Object.DestroyImmediate(mesh);
                            continue;
                        }
                    }
                    var moorings = new Matrix4x4[item.instances];
                    for (int i = 0; i < moorings.Length; i++)
                    {
                        var matrix = Matrix4x4.identity;
                        for (int r = 0; r < 3; r++)
                            for (int c = 0; c < 4; c++) matrix[r, c] = reader.ReadSingle();
                        moorings[i] = matrix;
                    }
                    foreach (var section in ShoreSections(mesh,item))
                    {
                        parts.Add(new Part { name = item.name, kind = item.kind, paint = item.paint,
                            mesh = section, moorings = moorings, gloss = item.gloss });
                        AssetDatabase.AddObjectToAsset(section, regatta);
                    }
                }
                regatta.parts = parts.ToArray();
                reader.BaseStream.Position = start + catalog.farOffset;
                var distant = new int[catalog.farCount];
                for (int i = 0; i < distant.Length; i += 3)
                {
                    distant[i] = reader.ReadInt32();
                    distant[i+2] = reader.ReadInt32();
                    distant[i+1] = reader.ReadInt32();
                }
                foreach (var part in regatta.parts)
                {
                    if (part.kind == "sailor")
                    {
                        part.distant = UnityEngine.Object.Instantiate(part.mesh);
                        part.distant.name = part.name + " • distant";
                        part.distant.triangles = distant;
                        part.distant.bounds = part.mesh.bounds;
                        MeshUtility.Optimize(part.distant);
                        AssetDatabase.AddObjectToAsset(part.distant, regatta);
                    }
                    MeshUtility.Optimize(part.mesh);
                    if (part.kind == "solid" || part.kind == "prop" || part.kind == "yacht" ||
                        (part.kind == "bank" && part.name != "shore-strip"))
                        MeshUtility.SetMeshCompression(part.mesh, ModelImporterMeshCompression.Low);
                    EditorUtility.SetDirty(part.mesh);
                }
                EditorUtility.SetDirty(regatta);
                AssetDatabase.SaveAssets();
                Debug.Log($"Regatta imported {parts.Count} parts and {regatta.maps.Length} textures");
                return regatta;
            }
            catch
            {
                AssetDatabase.DeleteAsset(Target);
                throw;
            }
        }

        // The original batches span both banks, so even a camera pointed out
        // of the cove draws the opposite bank. Give large batches four local
        // bounds. Each triangle belongs to one section, including at the seams.
        private static IEnumerable<Mesh> ShoreSections(Mesh mesh, Geometry item)
        {
            if (item.kind != "bank" || item.indices < 30000 || mesh.bounds.size.magnitude < 400)
            {
                yield return mesh;
                yield break;
            }
            var centre = mesh.bounds.center;
            var positions = mesh.vertices;
            var normals = mesh.normals;
            var uv = mesh.uv;
            var colours = mesh.colors32;
            var indices = mesh.triangles;
            var groups = new List<int>[4];
            for (int i = 0; i < groups.Length; i++) groups[i] = new List<int>();
            for (int i = 0; i < indices.Length; i += 3)
            {
                var p = (positions[indices[i]] + positions[indices[i+1]] + positions[indices[i+2]]) / 3;
                var group = groups[(p.x < centre.x ? 1 : 0) + (p.z < centre.z ? 2 : 0)];
                group.Add(indices[i]); group.Add(indices[i+1]); group.Add(indices[i+2]);
            }
            int total = 0;
            for (int i = 0; i < groups.Length; i++)
            {
                var group = groups[i];
                if (group.Count == 0) continue;
                total += group.Count;
                var ids = new Dictionary<int,int>();
                var p = new List<Vector3>();
                var n = new List<Vector3>();
                var t = new List<Vector2>();
                var c = new List<Color32>();
                for (int j = 0; j < group.Count; j++)
                {
                    int id = group[j];
                    if (!ids.TryGetValue(id,out int next))
                    {
                        ids[id] = next = p.Count;
                        p.Add(positions[id]); n.Add(normals[id]); t.Add(uv[id]); c.Add(colours[id]);
                    }
                    group[j] = next;
                }
                var section = new Mesh { name = mesh.name+" "+i,
                    indexFormat = p.Count > 65535 ? IndexFormat.UInt32 : IndexFormat.UInt16 };
                section.SetVertices(p); section.SetNormals(n); section.SetUVs(0,t); section.SetColors(c);
                section.SetTriangles(group,0);
                yield return section;
            }
            if (total != indices.Length) throw new InvalidDataException("Incomplete bank " + item.name);
            UnityEngine.Object.DestroyImmediate(mesh);
        }

        private static Mesh ReadMesh(BinaryReader source, Geometry item)
        {
            int count = item.vertices;
            var positions = new Vector3[count];
            var normals = new Vector3[count];
            var uv = new Vector2[count];
            var colours = new Color32[count];
            for (int i = 0; i < count; i++)
            {
                positions[i] = new Vector3(source.ReadSingle(), source.ReadSingle(), source.ReadSingle());
                normals[i] = new Vector3(source.ReadSingle(), source.ReadSingle(), source.ReadSingle());
                uv[i] = new Vector2(source.ReadSingle(), source.ReadSingle());
                colours[i] = new Color32(source.ReadByte(), source.ReadByte(), source.ReadByte(), source.ReadByte());
            }
            int[] triangles = new int[item.indices];
            for (int i = 0; i < triangles.Length; i += 3)
            {
                triangles[i] = source.ReadInt32();
                triangles[i + 2] = source.ReadInt32();
                triangles[i + 1] = source.ReadInt32();
            }
            // Scenery and rigid boat parts arrive as triangle lists. Share only exact
            // duplicates, preserving every UV seam, hard edge and paint boundary.
            // Morph targets and moving crew depend on the original vertex IDs.
            if (item.kind == "bank" || item.kind == "ground" || item.kind == "prop" || item.kind == "canopy" ||
                item.kind == "rower" || item.kind == "paint" || item.kind == "solid")
            {
                var known = new Dictionary<(Vector3,Vector3,Vector2,Color32),int>();
                var remap = new int[count];
                int used = 0;
                for (int i = 0; i < count; i++)
                {
                    var key = (positions[i],normals[i],uv[i],colours[i]);
                    if (!known.TryGetValue(key,out int slot))
                    {
                        slot = used++;
                        known.Add(key,slot);
                        positions[slot] = positions[i]; normals[slot] = normals[i];
                        uv[slot] = uv[i]; colours[slot] = colours[i];
                    }
                    remap[i] = slot;
                }
                for (int i = 0; i < triangles.Length; i++) triangles[i] = remap[triangles[i]];
                count = used;
                Array.Resize(ref positions,count); Array.Resize(ref normals,count);
                Array.Resize(ref uv,count); Array.Resize(ref colours,count);
            }
            var mesh = new Mesh {
                name = item.name,
                indexFormat = count > 65535 ? IndexFormat.UInt32 : IndexFormat.UInt16,
                vertices = positions, uv = uv, colors32 = colours, triangles = triangles
            };
            if (item.kind == "sailor") mesh.RecalculateNormals();
            if (item.kind == "canopy")
            {
                mesh.SetUVs(1,normals);
            }
            else if (item.kind != "sailor") mesh.normals = normals;
            mesh.RecalculateBounds();
            if (item.kind == "canopy")
            {
                var bounds = mesh.bounds;
                bounds.Expand(32);
                mesh.bounds = bounds;
            }
            return mesh;
        }
    }
}
