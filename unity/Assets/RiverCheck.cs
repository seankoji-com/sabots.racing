#if !UNITY_EDITOR && (UNITY_IOS || TOMTOM_RIVER_CHECK)
using System;
using System.IO;
using System.Runtime.InteropServices;
using UnityEngine;
using Stopwatch = System.Diagnostics.Stopwatch;

namespace TomTom
{
    // Only the standalone comparison product compiles this class. The normal
    // Mac app and both Web games have no link to the runner or its documents.
    internal sealed class RiverCheck : IDisposable
    {
#if UNITY_IOS
        const string Plugin = "__Internal";
#else
        const string Plugin = "RiverMonitor";
#endif
        [DllImport(Plugin)] static extern int RCStart(string root, string output);
        [DllImport(Plugin)] static extern int RCWidth();
        [DllImport(Plugin)] static extern int RCHeight();
        [DllImport(Plugin)] static extern int RCBegin(int number);
        [DllImport(Plugin)] static extern int RCState();
        [DllImport(Plugin)] static extern int RCSave([In] double[] rows, int count, string gpu);
        [DllImport(Plugin)] static extern void RCStop(string message);
        [DllImport(Plugin)] static extern void RCClose();

        [Serializable] internal sealed class Stage
        {
            public int number, pair, first, end;
            public bool adaptive;
            public string engine, quality;
        }
        [Serializable] internal sealed class Plan
        {
            public string identifier, digest;
            public int version, boats;
            public bool quick;
            public Stage[] steps;
            public int[] controls;
        }

        enum State { Setup, Next, Web, Sailing, Save, Finished }
        readonly Camera camera;
        readonly NativeHelm helm;
        readonly Plan plan;
        readonly string root, output;
        readonly double[] rows = new double[18 * 8192];
        RenderTexture picture;
        State state;
        Stage stage;
        int width, height, index, count, tick, serial;
        bool opened, passed;
        double nextTime, deadline, finishedAt;

        public RiverCheck(Camera camera, string source)
        {
            this.camera = camera;
            camera.enabled = false;
            root = Path.Combine(Application.streamingAssetsPath,"RiverCheck");
            string path = Path.Combine(root,"plan.json");
            plan = JsonUtility.FromJson<Plan>(File.ReadAllText(path));
            if (plan == null || plan.version != 1 || plan.boats != 4 || plan.steps.Length != 17 ||
                plan.identifier != "com.seankoji.rivercheck.b26122801")
                throw new InvalidDataException("Invalid River Check plan");
#if UNITY_IOS
            if (Application.identifier != plan.identifier || plan.quick)
                throw new InvalidOperationException("River Check needs its own full iPad build");
            string basePath = Path.Combine(Application.persistentDataPath,"RiverCheck");
#else
            string[] args = Environment.GetCommandLineArgs();
            int flag = Array.IndexOf(args,"-river-output");
            if (flag < 0 || flag+1 >= args.Length || !Path.IsPathRooted(args[flag+1]))
                throw new InvalidOperationException("Missing rehearsal output directory");
            string basePath = args[flag+1];
#endif
            output = Path.Combine(basePath,DateTime.UtcNow.ToString("yyyyMMdd-HHmmss-fff"));
            Directory.CreateDirectory(output);
            File.Copy(path,Path.Combine(output,"plan.json"));
            helm = new NativeHelm(source);
            deadline = Time.realtimeSinceStartupAsDouble + 35;
            Application.logMessageReceived += OnLog;
        }

        void OnLog(string condition, string trace, LogType type)
        {
            if (type == LogType.Exception || type == LogType.Error)
                Stop("Player error. " + condition.Substring(0,Math.Min(140,condition.Length)));
        }

        public bool Step(FleetFrame frame)
        {
            try { return Advance(frame); }
            catch (Exception e) { Stop(e.Message); return false; }
        }

        bool Advance(FleetFrame frame)
        {
            double now = Time.realtimeSinceStartupAsDouble;
            if (state == State.Finished)
            {
#if UNITY_STANDALONE_OSX
                if (now > finishedAt+3) Application.Quit(passed ? 0 : 1);
#endif
                return false;
            }
            if (now > deadline) throw new TimeoutException("Trial took too long");
            if (state == State.Setup)
            {
                if (now < 1 || !Application.isFocused || RCStart(root,output)==0) return false;
                opened = true;
                width = RCWidth(); height = RCHeight();
                if (width < height || width < 480 || height < 300)
                    throw new InvalidOperationException("Expected a landscape window");
                Schedule(now);
                return false;
            }
            if (RCState() < 0) { Stop("Trial interrupted. See the run log."); return false; }
            if (state == State.Save)
            {
                if (RCSave(rows,count,SystemInfo.graphicsDeviceName)!=1)
                    throw new IOException("Could not write native results");
#if UNITY_STANDALONE_OSX
                if (plan.quick && index<=4) SaveRehearsalView();
#endif
                Schedule(now);
                return false;
            }
            if (state == State.Web)
            {
                if (RCState()==1) Schedule(now);
                return false;
            }
            if (state == State.Next)
            {
                if (now < nextTime) return false;
                if (index == plan.steps.Length) { Stop(""); return false; }
                stage = plan.steps[index++];
                if (stage.number != index || stage.end+15 > plan.controls.Length ||
                    (stage.engine != "unity" && stage.engine != "three"))
                    throw new InvalidDataException("Unexpected trial");
                if (width!=RCWidth() || height!=RCHeight())
                    throw new InvalidOperationException("The window changed size");
                deadline = now+stage.end/60.0+80;
                if (RCBegin(index)!=1) throw new InvalidOperationException("Cannot start trial");
                if (stage.engine == "three")
                {
                    state = State.Web;
                    return false;
                }
                int samples = stage.quality == "high" ? 4 : 1;
                picture = new RenderTexture(width,height,24,RenderTextureFormat.ARGB32) {
                    name="River Check scene", antiAliasing=samples, useMipMap=false
                };
                if (!picture.Create() || picture.antiAliasing != samples)
                    throw new InvalidOperationException("Unexpected native sample count");
                camera.targetTexture = picture;
                serial = count = tick = 0;
                helm.Step(frame,0,(float)width/height,0,1,0,samples==4?0:2);
                state = State.Sailing;
                return true;
            }
            // The input packet includes every 60 Hz tick even when the
            // previous frame took a long time to present.
            int mask=0;
            for (int i=0;i<15;i++) mask |= plan.controls[tick+i] << (2*i);
            helm.Step(frame,Mathf.Min(.25f,Time.unscaledDeltaTime),(float)width/height,~mask,0,0,
                stage.quality=="high"?0:2);
            return true;
        }

        public void Drawn(FleetFrame frame)
        {
            if (state != State.Sailing) return;
            double time = Stopwatch.GetTimestamp()*1000.0/Stopwatch.Frequency;
            serial++;
            tick = (int)frame.data[30];
            if (tick < stage.first) return;
            if (frame.Boats != 4 || frame.Preview || frame.Preset != (stage.quality=="high"?0:2) ||
                picture.width != width || picture.height != height || !picture.IsCreated() ||
                camera.pixelWidth != width || camera.pixelHeight != height || count >= rows.Length/18)
            {
                Stop("Unexpected scene dimensions or fleet");
                return;
            }
            int p=count++*18;
            rows[p++] = time;
            rows[p++] = tick;
            rows[p++] = serial;
            rows[p++] = width;
            rows[p++] = height;
            rows[p++] = picture.antiAliasing==1 ? 0 : picture.antiAliasing;
            for (int i=0;i<frame.Boats;i++)
            {
                int k=FleetFrame.FirstBoat+i*FleetFrame.Stride;
                rows[p++]=frame.data[k]; rows[p++]=frame.data[k+2]; rows[p++]=frame.data[k+3];
            }
            if (tick >= stage.end) state = State.Save;
        }

        public void Present()
        {
            if (picture && Event.current.type==EventType.Repaint)
                GUI.DrawTexture(new Rect(0,0,Screen.width,Screen.height),picture,ScaleMode.StretchToFill,false);
        }

#if UNITY_STANDALONE_OSX
        // Only after the short Mac rehearsal's measurement has ended.
        void SaveRehearsalView()
        {
            var old=RenderTexture.active;
            var flat=RenderTexture.GetTemporary(width,height,0,RenderTextureFormat.ARGB32);
            var photo=new Texture2D(width,height,TextureFormat.RGB24,false);
            try
            {
                Graphics.Blit(picture,flat);
                RenderTexture.active=flat;
                photo.ReadPixels(new Rect(0,0,width,height),0,0);
                photo.Apply();
                File.WriteAllBytes(Path.Combine(output,"unity-"+stage.quality+".png"),photo.EncodeToPNG());
            }
            finally
            {
                RenderTexture.active=old;
                RenderTexture.ReleaseTemporary(flat);
                UnityEngine.Object.Destroy(photo);
            }
        }
#endif

        void Schedule(double now)
        {
            Release();
            state=State.Next;
            nextTime=now+(plan.quick ? .5 : 2);
            deadline=now+20;
        }

        void Release()
        {
            if (!picture) return;
            camera.targetTexture = null;
            picture.Release();
            UnityEngine.Object.Destroy(picture);
            picture = null;
        }

        void Stop(string message)
        {
            if (state == State.Finished) return;
            state = State.Finished;
            passed = string.IsNullOrEmpty(message);
            finishedAt = Time.realtimeSinceStartupAsDouble;
            if (opened) RCStop(message);
            else File.WriteAllText(Path.Combine(output,"failed.txt"),message);
        }

        public void Dispose()
        {
            Application.logMessageReceived -= OnLog;
            if (opened) RCClose();
            Release();
            helm?.Dispose();
        }
    }
}
#endif
