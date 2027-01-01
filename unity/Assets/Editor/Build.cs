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
        [MenuItem("sabots.racing/Import Lane Cove")]
        public static void Import()
        {
            ImportRegatta.Load();
        }

        [MenuItem("sabots.racing/Open sailing scene")]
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
                const string music = "Assets/Generated/DeckParty.mp3";
                File.Copy("../public/deck-party.mp3", music, true);
                AssetDatabase.ImportAsset(music, ImportAssetOptions.ForceSynchronousImport);
                race.deckMusic = AssetDatabase.LoadAssetAtPath<AudioClip>(music);
                if (!race.deckMusic) throw new InvalidOperationException("Missing party music");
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

        [MenuItem("sabots.racing/Build Web player")]
        public static void Web()
        {
            Scene();
            BuildWeb("Assets/Generated/LaneCove.unity", "engine");
        }

#if UNITY_EDITOR_OSX && UNITY_STANDALONE_OSX
        [MenuItem("sabots.racing/Build Apple silicon app")]
        public static void Mac()
        {
            CreateScene(true);
            PlayerSettings.companyName = "sabots.racing";
            PlayerSettings.productName = "sabots.racing";
            PlayerSettings.SplashScreen.show = false;
            PlayerSettings.colorSpace = ColorSpace.Gamma;
            PlayerSettings.fullScreenMode = FullScreenMode.Windowed;
            PlayerSettings.resizableWindow = true;
            PlayerSettings.defaultScreenWidth = 1280;
            PlayerSettings.defaultScreenHeight = 720;
            var icon = AssetDatabase.LoadAssetAtPath<Texture2D>("Assets/Editor/SabotsRacing.png");
            if (!icon) throw new InvalidOperationException("Missing sabots.racing application icon");
            var platform = UnityEditor.Build.NamedBuildTarget.Standalone;
            var sizes = PlayerSettings.GetIconSizes(platform, IconKind.Application);
            PlayerSettings.SetIcons(platform, sizes.Select(_ => icon).ToArray(), IconKind.Application);
            UnityEditor.OSXStandalone.UserBuildSettings.architecture = UnityEditor.Build.OSArchitecture.ARM64;
            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
                scenes = new[] { "Assets/Generated/Mac.unity" },
                locationPathName = Path.GetFullPath("../.artifacts/unity-port/sabots.racing.app"),
                target = BuildTarget.StandaloneOSX, options = BuildOptions.None
            });
            var result = report.summary;
            if (result.result != BuildResult.Succeeded)
                throw new InvalidOperationException($"Mac player {result.result} with {result.totalErrors} errors");
            Debug.Log($"sabots.racing Mac built, {result.totalSize} bytes in {result.totalTime.TotalSeconds:F1} seconds");
        }
#endif

        private static void BuildWeb(string scene, string name)
        {
            PlayerSettings.companyName = "sabots.racing";
            PlayerSettings.productName = "sabots.racing";
            PlayerSettings.SplashScreen.show = false;
            // Gzip only for the way out: tools/unity/pack.mjs undoes it, and packs the files harder. That does better on
            // scenery Unity has not already packed loosely, hence UncompressedAssetBundle.
            PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Gzip;
            PlayerSettings.WebGL.decompressionFallback = false;
            PlayerSettings.SplashScreen.showUnityLogo = false;
            PlayerSettings.WebGL.dataCaching = false;
            // The race goes on while another window beside the browser has the keyboard. In a hidden tab the browser stops it.
            PlayerSettings.runInBackground = true;
            PlayerSettings.colorSpace = ColorSpace.Gamma;
            var location = Path.GetFullPath("../.artifacts/unity-port/" + name);
            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
            {
                scenes = new[] { scene },
                locationPathName = location,
                target = BuildTarget.WebGL,
                options = BuildOptions.UncompressedAssetBundle
            });
            var summary = report.summary;
            if (summary.result != BuildResult.Succeeded)
                throw new InvalidOperationException($"Web player {summary.result} with {summary.totalErrors} errors");
            Debug.Log($"sabots.racing Web built at {location}, {summary.totalSize} bytes, {summary.totalTime.TotalSeconds:F1} s");
        }
    }
}
