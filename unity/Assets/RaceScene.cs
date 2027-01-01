#if !UNITY_EDITOR && (UNITY_IOS || TOMTOM_RIVER_CHECK)
#define RIVER_LAB
#endif
using UnityEngine;

namespace TomTom
{
    [RequireComponent(typeof(Camera))]
    public sealed class RaceScene : MonoBehaviour
    {
        public Regatta regatta;
        public Shader[] shaders;
        readonly FleetFrame frame = new FleetFrame();
        readonly Sabot[] boats = new Sabot[FleetFrame.MaxBoats];
        SceneArt art;
        Camera lens;
        Cove cove;
        River river;
        Wakes wakes;
        BowSpray spray;
        Splashes splashes;
        Wildlife wildlife;
        Quads quads;
        Breeze breeze;
        Mesh sail, cord;
        int frames, previousCount, preset = -1;
        bool ready;
#if UNITY_EDITOR_OSX || UNITY_STANDALONE_OSX || UNITY_IOS
        public TextAsset macRules;
        public AudioClip deckMusic;
        AudioSource stereo;
#endif
#if RIVER_LAB
        RiverCheck check;
        void OnGUI() { check?.Present(); }
#elif UNITY_EDITOR_OSX || UNITY_STANDALONE_OSX
        MacSailing mac;
        void OnGUI() { mac?.Draw(); }
        void OnApplicationFocus(bool focused) { if (!focused) mac?.Pause(); }
#endif

        void Awake()
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            WebGLInput.captureAllKeyboardInput = false;
#endif
            Application.targetFrameRate = -1;
            QualitySettings.vSyncCount = Application.platform == RuntimePlatform.OSXPlayer ? 1 : 0;
            QualitySettings.shadows = ShadowQuality.Disable;
            QualitySettings.anisotropicFiltering = AnisotropicFiltering.Enable;
            lens = GetComponent<Camera>();
#if UNITY_EDITOR_OSX || UNITY_STANDALONE_OSX || UNITY_IOS
            if (deckMusic)
            {
                gameObject.AddComponent<AudioListener>();
                stereo = gameObject.AddComponent<AudioSource>();
                stereo.loop = true;
                stereo.clip = deckMusic;
                stereo.volume = 0;
            }
#endif
            lens.clearFlags = CameraClearFlags.SolidColor;
            lens.backgroundColor = new Color(.74f,.83f,.92f);
            lens.allowHDR = false;
            lens.allowMSAA = true;
            lens.nearClipPlane = .055f;
            lens.farClipPlane = 5000;
            lens.useOcclusionCulling = false;
            art = new SceneArt(regatta, new GameObject("Lane Cove River").transform, shaders);
            cove = new Cove(art);
            river = new River(art);
            wakes = new Wakes(art);
            spray = new BowSpray(art);
            splashes = new Splashes(art);
            wildlife = new Wildlife(art);
            quads = new Quads(art);
            breeze = new Breeze(art);
            sail = Sabot.Sail(art);
            cord = Sabot.MakeCord(art);
#if RIVER_LAB
            // The scene texture applies the measured sample count, once.
            QualitySettings.antiAliasing = 0;
            Application.targetFrameRate = 60;
            check = RiverCheck.Open(lens,macRules.text);
#elif UNITY_EDITOR_OSX || UNITY_STANDALONE_OSX
            if (macRules) mac = new MacSailing(macRules.text);
            #if UNITY_EDITOR_OSX
            else if (System.IO.File.Exists("../.artifacts/unity-port/helm.js"))
                mac = new MacSailing(System.IO.File.ReadAllText("../.artifacts/unity-port/helm.js"));
            #endif
#endif
        }

        void Update()
        {
            ready = frame.Read();
#if RIVER_LAB
            ready = check != null && check.Step(frame);
#elif UNITY_EDITOR_OSX || UNITY_STANDALONE_OSX
            if (mac != null) ready = mac.Step(frame);
#endif
#if UNITY_EDITOR
            if (!ready && frame.data[0] == 0) { EditorPreview(); ready = true; }
#endif
#if (UNITY_WEBGL && !UNITY_EDITOR) || RIVER_LAB
            // Update still runs while the camera is disabled. Let the browser keep
            // the last picture behind a pause menu or the local two-player game.
            if (lens.enabled != ready) lens.enabled = ready;
#endif
            if (!ready)
            {
#if UNITY_EDITOR_OSX || UNITY_STANDALONE_OSX || UNITY_IOS
                if (stereo && stereo.isPlaying) stereo.Pause();
#endif
                // A paused camera still has to follow device rotation.
                lens.aspect = (float)Screen.width / Mathf.Max(1,Screen.height);
                return;
            }
            if (preset != frame.Preset)
            {
                preset = frame.Preset;
#if !RIVER_LAB
                QualitySettings.antiAliasing = preset == 2 ? 0 : 4;
#endif
            }
            transform.SetPositionAndRotation(frame.Eye, frame.Look);
            lens.fieldOfView = frame.Fov;
            lens.aspect = frame.data[2];
            for (int i = 0; i < frame.Boats; i++)
            {
                if (boats[i] == null) boats[i] = new Sabot(art,i,sail,cord);
                boats[i].Apply(frame);
            }
            for (int i = frame.Boats; i < previousCount; i++) boats[i].Hide();
            previousCount = frame.Boats;
            cove.Update(frame, lens, frames);
#if UNITY_EDITOR_OSX || UNITY_STANDALONE_OSX || UNITY_IOS
            if (stereo)
            {
                float distance = Mathf.Sqrt(cove.PartyRange);
                float target = frame.Preview ? 0 : .78f * Mathf.Clamp01((90-distance)/35) / (1 + distance*distance/625);
                stereo.volume = Mathf.MoveTowards(stereo.volume, target, Time.unscaledDeltaTime*3);
                if (stereo.volume > 0)
                {
                    stereo.panStereo = .85f * Vector3.Dot(lens.transform.right, (cove.NearestParty-frame.Eye).normalized);
                    if (!stereo.isPlaying) stereo.Play();
                }
                else if (stereo.isPlaying) stereo.Stop();
            }
#endif
            wakes.Update(frame, boats, lens);
            spray.Update(frame, boats);
            splashes.Update(frame);
            wildlife.Update(frame);
            quads.Update(frame);
            breeze.Update(frame);
            river.Update(frame, lens, frames);
            frames++;
        }

        void OnPostRender()
        {
            if (ready) frame.Drawn(river.Reflections);
#if RIVER_LAB
            if (ready) check.Drawn(frame);
#elif UNITY_STANDALONE_OSX && !UNITY_EDITOR
            mac?.CheckFrame(frame);
#endif
        }

        void OnDestroy()
        {
#if RIVER_LAB
            check?.Dispose();
#elif UNITY_EDITOR_OSX || UNITY_STANDALONE_OSX
            mac?.Dispose();
#endif
            river?.Release();
            if (art == null) return;
            // Unity may already have removed other root objects on scene unload.
            if (art.root) Destroy(art.root.gameObject);
            art.Release();
        }

#if UNITY_EDITOR
        // Asset preview for non-Mac editors or while the native rules bundle is absent.
        void EditorPreview()
        {
            var f = frame.data;
            f[1] = Time.time;
            f[2] = (float)Screen.width / Mathf.Max(1, Screen.height);
            f[4] = 5*Mathf.Sin(.22f*f[1]); f[5] = 2.2f; f[6] = -6;
            var q = Quaternion.LookRotation(new Vector3(0,1.6f,0) - frame.Eye);
            f[7] = q.x; f[8] = q.y; f[9] = q.z; f[10] = q.w; f[11] = 50;
            f[12] = 30; f[13] = 9; f[14] = 1;
            f[FleetFrame.Sunlight] = -.68f; f[FleetFrame.Sunlight+1] = .62f; f[FleetFrame.Sunlight+2] = .39f;
            int k = FleetFrame.FirstBoat;
            f[k+4] = 6; f[k+6] = 26; f[k+10] = -.7f; f[k+12] = -1; f[k+15] = 1;
            f[k+14] = System.Array.FindIndex(regatta.fleet,b => b.name == "Tom Tom");
            for (int i = 0; i < 8; i++)
            {
                f[32+4*i] = -2-i*.6f; f[33+4*i] = -.5f-i;
                f[34+4*i] = .024f/(1+i); f[35+4*i] = -Time.time*(2+i*.33f);
            }
        }
#endif
    }
}
