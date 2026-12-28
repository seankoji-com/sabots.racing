using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace TomTom
{
    public static class Build
    {
        [MenuItem("Tom Tom/Import Lane Cove")]
        public static void Import()
        {
            ImportRegatta.Load();
        }

        [MenuItem("Tom Tom/Open sailing scene")]
        public static void Scene() => CreateScene(false);

        internal static void CreateScene(bool native)
        {
            var regatta = ImportRegatta.Load();
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var race = new GameObject("Chase camera").AddComponent<RaceScene>();
            race.regatta = regatta;
#if UNITY_EDITOR_OSX
            if (native)
            {
                const string script = "../.artifacts/unity-port/helm.js";
                const string target = "Assets/Generated/Helm.txt";
                if (!File.Exists(script)) throw new FileNotFoundException("Run node tools/unity/native.mjs",script);
                File.Copy(script,target,true);
                AssetDatabase.ImportAsset(target,ImportAssetOptions.ForceSynchronousImport);
                race.macRules = AssetDatabase.LoadAssetAtPath<TextAsset>(target);
                if (!race.macRules) throw new InvalidOperationException("Missing bundled Mac rules");
            }
#endif
            race.shaders = AssetDatabase.FindAssets("t:Shader", new[] { "Assets/Shaders" })
                .Select(id => AssetDatabase.LoadAssetAtPath<Shader>(AssetDatabase.GUIDToAssetPath(id))).ToArray();
            foreach (var shader in race.shaders)
                if (ShaderUtil.ShaderHasError(shader))
                {
                    var diagnostics = ShaderUtil.GetShaderMessages(shader)
                        .Select(issue => $"{issue.file}({issue.line}) {issue.message}");
                    throw new InvalidOperationException("Shader " + shader.name + "\n" + string.Join("\n", diagnostics));
                }
            string path = native ? "Assets/Generated/Mac.unity" : "Assets/Generated/LaneCove.unity";
            if (!EditorSceneManager.SaveScene(scene, path)) throw new IOException(path);
        }

        [MenuItem("Tom Tom/Build Web player")]
        public static void Web()
        {
            Scene();
            BuildWeb("Assets/Generated/LaneCove.unity", "engine");
        }

#if UNITY_EDITOR_OSX && UNITY_STANDALONE_OSX
        [MenuItem("Tom Tom/Build Apple silicon app")]
        public static void Mac()
        {
            CreateScene(true);
            PlayerSettings.companyName = "Tom Tom";
            PlayerSettings.productName = "Tom Tom";
            PlayerSettings.SplashScreen.show = false;
            PlayerSettings.colorSpace = ColorSpace.Gamma;
            PlayerSettings.fullScreenMode = FullScreenMode.Windowed;
            PlayerSettings.resizableWindow = true;
            PlayerSettings.defaultScreenWidth = 1280;
            PlayerSettings.defaultScreenHeight = 720;
            var icon = AssetDatabase.LoadAssetAtPath<Texture2D>("Assets/Editor/TomTom.png");
            if (!icon) throw new InvalidOperationException("Missing Tom Tom application icon");
            var platform = UnityEditor.Build.NamedBuildTarget.Standalone;
            var sizes = PlayerSettings.GetIconSizes(platform, IconKind.Application);
            PlayerSettings.SetIcons(platform, sizes.Select(_ => icon).ToArray(), IconKind.Application);
            UnityEditor.OSXStandalone.UserBuildSettings.architecture = UnityEditor.Build.OSArchitecture.ARM64;
            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
                scenes = new[] { "Assets/Generated/Mac.unity" },
                locationPathName = Path.GetFullPath("../.artifacts/unity-port/Tom Tom.app"),
                target = BuildTarget.StandaloneOSX, options = BuildOptions.None
            });
            var result = report.summary;
            if (result.result != BuildResult.Succeeded)
                throw new InvalidOperationException($"Mac player {result.result} with {result.totalErrors} errors");
            Debug.Log($"Tom Tom Mac built, {result.totalSize} bytes in {result.totalTime.TotalSeconds:F1} seconds");
        }
#endif

        // A minimal Web player also exercises IL2CPP, the platform module and shader compilation.
        public static void Smoke()
        {
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var camera = new GameObject("Test camera").AddComponent<Camera>();
            camera.clearFlags = CameraClearFlags.SolidColor;
            camera.backgroundColor = new Color32(26, 78, 112, 255);
            camera.transform.position = new Vector3(0, 0, -4);
            var mesh = new Mesh();
            mesh.vertices = new[] { new Vector3(-1, -1), new Vector3(-1, 1), new Vector3(.7f, -1) };
            mesh.triangles = new[] { 0, 1, 2 };
            var sail = new GameObject("Test sail");
            sail.AddComponent<MeshFilter>().sharedMesh = mesh;
            sail.AddComponent<MeshRenderer>().sharedMaterial = new Material(Shader.Find("Unlit/Color"));
            Directory.CreateDirectory("Assets/Generated");
            const string path = "Assets/Generated/Smoke.unity";
            if (!EditorSceneManager.SaveScene(scene, path)) throw new IOException(path);
            BuildWeb(path, "smoke");
        }

        private static void BuildWeb(string scene, string name)
        {
            PlayerSettings.companyName = "Tom Tom";
            PlayerSettings.productName = "Tom Tom";
            PlayerSettings.SplashScreen.show = false;
            PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Disabled;
            PlayerSettings.WebGL.dataCaching = false;
            PlayerSettings.runInBackground = false;
            PlayerSettings.colorSpace = ColorSpace.Gamma;
            var location = Path.GetFullPath("../.artifacts/unity-port/" + name);
            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
            {
                scenes = new[] { scene },
                locationPathName = location,
                target = BuildTarget.WebGL,
                options = BuildOptions.None
            });
            var summary = report.summary;
            if (summary.result != BuildResult.Succeeded)
                throw new InvalidOperationException($"Web player {summary.result} with {summary.totalErrors} errors");
            Debug.Log($"Tom Tom Web built at {location}, {summary.totalSize} bytes, {summary.totalTime.TotalSeconds:F1} s");
        }
    }
}
