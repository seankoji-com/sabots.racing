#if UNITY_EDITOR_OSX
using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEngine.Rendering;
#if UNITY_IOS
using UnityEditor.iOS.Xcode;
#endif

namespace TomTom
{
    // Invoked only by the isolated build under .artifacts. No provisioning,
    // device discovery, uploads or edits to the shipped iOS app.
    public static class RiverBuild
    {
        const string Bundle = "com.seankoji.rivercheck.b26122801";
        const string Name = "River Check";
        const string Root = "../.artifacts/unity-port/";

        static void Settings(NamedBuildTarget platform)
        {
            if (!File.Exists("Assets/StreamingAssets/RiverCheck/plan.json"))
                throw new InvalidOperationException("Use tools/unity/ipad/build.mjs in a separate staged project");
            Build.CreateScene(true);
            PlayerSettings.companyName = "River Check";
            PlayerSettings.productName = Name;
            PlayerSettings.bundleVersion = "1.0";
            PlayerSettings.SplashScreen.show = false;
            PlayerSettings.colorSpace = ColorSpace.Gamma;
            PlayerSettings.SetApplicationIdentifier(platform,Bundle);
        }

        static void Player(string output, BuildTarget target, params string[] extra)
        {
            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
                scenes = new[] { "Assets/Generated/Mac.unity" },
                target = target, locationPathName = output,
                extraScriptingDefines = new[] { "TOMTOM_RIVER_CHECK" }.Concat(extra).ToArray(),
                options = BuildOptions.None
            });
            if (report.summary.result != BuildResult.Succeeded)
                throw new InvalidOperationException(target+" test player failed");
            Debug.Log("River Check exported "+target+" with "+report.summary.totalSize+" bytes");
        }

#if UNITY_STANDALONE_OSX
        public static void Rehearse()
        {
            Settings(NamedBuildTarget.Standalone);
            PlayerSettings.defaultScreenWidth = 1180;
            PlayerSettings.defaultScreenHeight = 820;
            PlayerSettings.fullScreenMode = FullScreenMode.Windowed;
            PlayerSettings.runInBackground = true;
            PlayerSettings.resizableWindow = false;
            UnityEditor.OSXStandalone.UserBuildSettings.architecture = UnityEditor.Build.OSArchitecture.ARM64;
            Player(Path.GetFullPath(Root+Name+".app"),BuildTarget.StandaloneOSX);
        }
#endif

#if UNITY_IOS
        public static void Export() => Export(false);

        // The same app for an iPad simulator. It can rehearse the switch between
        // players and the saving of results. Its frame rates mean nothing.
        public static void Simulate() => Export(true);

        static void Export(bool simulator)
        {
            Settings(NamedBuildTarget.iOS);
            PlayerSettings.iOS.sdkVersion = simulator ? iOSSdkVersion.SimulatorSDK : iOSSdkVersion.DeviceSDK;
            if (simulator) PlayerSettings.iOS.simulatorSdkArchitecture = AppleMobileArchitectureSimulator.ARM64;
            PlayerSettings.iOS.targetDevice = iOSTargetDevice.iPadOnly;
            PlayerSettings.iOS.targetOSVersionString = "16.4";
            PlayerSettings.iOS.buildNumber = "1";
            PlayerSettings.iOS.appleEnableAutomaticSigning = false;
            PlayerSettings.defaultInterfaceOrientation = UIOrientation.LandscapeLeft;
            PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.iOS,false);
            PlayerSettings.SetGraphicsAPIs(BuildTarget.iOS,new[]{GraphicsDeviceType.Metal});
            var output = Path.GetFullPath(Root+"iPad");
            Player(output,BuildTarget.iOS,simulator ? new[] { "RIVER_SIMULATOR" } : new string[0]);
            string pbx = PBXProject.GetPBXProjectPath(output);
            var project = new PBXProject();
            project.ReadFromFile(pbx);
            var app = project.GetUnityMainTargetGuid();
            var lib = project.GetUnityFrameworkTargetGuid();
            foreach (var framework in new[] {"JavaScriptCore.framework","WebKit.framework","QuartzCore.framework"})
                project.AddFrameworkToProject(lib,framework,false);
            var plugin = project.FindFileGuidByProjectPath("Libraries/Plugins/iOS/Monitor.mm");
            if (string.IsNullOrEmpty(plugin)) throw new InvalidOperationException("Missing River Check host");
            project.SetCompileFlagsForFile(lib,plugin,new System.Collections.Generic.List<string>{"-fobjc-arc"});
            project.SetBuildProperty(app,"PRODUCT_BUNDLE_IDENTIFIER",Bundle);
            project.SetBuildProperty(app,"TARGETED_DEVICE_FAMILY","2");
            project.SetBuildProperty(app,"CODE_SIGN_STYLE","Manual");
            project.SetBuildProperty(app,"ENABLE_ON_DEMAND_RESOURCES","NO");
            project.WriteToFile(pbx);
            string plist = Path.Combine(output,"Info.plist");
            var info = new PlistDocument();
            info.ReadFromFile(plist);
            info.root.SetString("CFBundleDisplayName",Name);
            info.root.SetBoolean("UIRequiresFullScreen",true);
            info.root.SetBoolean("UIFileSharingEnabled",false);
            info.root.SetBoolean("LSSupportsOpeningDocumentsInPlace",false);
            info.WriteToFile(plist);
        }
#endif
    }
}
#endif
