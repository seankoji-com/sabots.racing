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
        [DllImport(Plugin)] static extern int RCNext();
        [DllImport(Plugin)] static extern int RCReady();
        [DllImport(Plugin)] static extern void RCFault(string message);
        [DllImport(Plugin)] static extern void RCNotice(string message);
        [DllImport(Plugin)] static extern int RCSave([In] double[] rows, int count, string gpu, double frameMs, double stepMs);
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
        bool opened, passed, trial;
        double nextTime, deadline, finishedAt, rules;

        // Without this, a failure here would leave a blank screen.
        public static RiverCheck Open(Camera camera, string source)
        {
            Screen.sleepTimeout = SleepTimeout.NeverSleep;
            try { return new RiverCheck(camera,source); }
            catch (Exception e)
            {
                camera.enabled = false;
                Screen.sleepTimeout = SleepTimeout.SystemSetting;
                RCNotice("River Check could not start\n\n"+e.Message+"\n\nClose it fully, then open it again.");
                return null;
            }
        }

        RiverCheck(Camera camera, string source)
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
            if (Application.identifier != plan.identifier)
                throw new InvalidOperationException("River Check needs its own app");
#if !RIVER_SIMULATOR
            if (plan.quick) throw new InvalidOperationException("River Check needs its full iPad build");
#endif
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
            Application.logMessageReceived += OnLog;
        }

        void OnLog(string condition, string trace, LogType type)
        {
            if (type == LogType.Exception || type == LogType.Error)
                Fault("Player error. " + condition.Substring(0,Math.Min(140,condition.Length)));
        }

        // The monitor retries a lost trial once, then moves on. It only takes
        // a note if no trial is running. Nothing can be saved before it opens.
        void Fault(string message)
        {
            if (state == State.Finished) return;
            if (opened) RCFault(message);
            else Stop(message);
        }

        public bool Step(FleetFrame frame)
        {
            try { return Advance(frame); }
            catch (Exception e)
            {
                if (!trial) { Stop(e.Message); return false; }
                Fault(e.Message);
                Schedule(Time.realtimeSinceStartupAsDouble);
                return false;
            }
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
            if (state == State.Setup)
            {
                // RCStart waits for a full landscape screen and says what to change.
                if (now < nextTime || now < 1 || !Application.isFocused) return false;
                nextTime = now+.5;
                if (RCStart(root,output)==0) return false;
                opened = true;
                width = RCWidth(); height = RCHeight();
                if (width < height || width < 480 || height < 300)
                    throw new InvalidOperationException("Expected a landscape window");
                Schedule(now);
                return false;
            }
            int signal = RCState();
            if (signal < 0) { Stop("The session stopped. See the run log."); return false; }
            if (signal == 2 && state != State.Next) { Schedule(now); return false; }
            if ((state == State.Sailing || state == State.Web) && now > deadline)
                throw new TimeoutException("Trial took too long");
            if (state == State.Save)
            {
                // The monitor has already recorded why if it refuses the result.
                if (RCSave(rows,count,SystemInfo.graphicsDeviceName,rules/Math.Max(1,count-1),StepCost(frame))!=1)
                {
                    Fault("Could not write native results");
                    return false;
                }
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
                index = RCNext();
                if (index > plan.steps.Length) { Stop(""); return false; }
                if (!Application.isFocused || RCReady()==0) { nextTime = now+1; return false; }
                stage = plan.steps[index-1];
                if (stage.number != index || stage.end+15 > plan.controls.Length ||
                    (stage.engine != "unity" && stage.engine != "three"))
                    throw new InvalidDataException("Unexpected trial");
                deadline = now+stage.end/60.0+80;
                if (RCBegin(index)!=1) throw new InvalidOperationException("Cannot start trial");
                trial = true;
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
                rules = 0;
                helm.Step(frame,0,(float)width/height,0,1,0,samples==4?0:2);
                state = State.Sailing;
                return true;
            }
            // The input packet includes every 60 Hz tick even when the
            // previous frame took a long time to present.
            int mask=0;
            for (int i=0;i<15;i++) mask |= plan.controls[tick+i] << (2*i);
            long begun = Stopwatch.GetTimestamp();
            helm.Step(frame,Mathf.Min(.25f,Time.unscaledDeltaTime),(float)width/height,~mask,0,0,
                stage.quality=="high"?0:2);
            if (count > 0) rules += Milliseconds(begun);
            return true;
        }

        static double Milliseconds(long since) => (Stopwatch.GetTimestamp()-since)*1000.0/Stopwatch.Frequency;

        // iOS gives JavaScriptCore no compiler inside an app, but WebKit has one.
        // After the timed window, both players time the same 300 rules steps.
        double StepCost(FleetFrame frame)
        {
            helm.Step(frame,0,(float)width/height,0,1,0,0);
            for (int i=0;i<300;i++) helm.Step(frame,1/60f,(float)width/height,0,0,0,0);
            long begun = Stopwatch.GetTimestamp();
            for (int i=0;i<300;i++) helm.Step(frame,1/60f,(float)width/height,0,0,0,0);
            return Milliseconds(begun)/300;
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
                Fault("Unexpected scene dimensions or fleet");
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
            trial=false;
            state=State.Next;
            nextTime=now+(plan.quick ? .5 : 2);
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
            Screen.sleepTimeout = SleepTimeout.SystemSetting;
            if (opened) RCStop(message);
            else
            {
                File.WriteAllText(Path.Combine(output,"failed.txt"),message);
                RCNotice("River Check could not start\n\n"+message+"\n\nClose it fully, then open it again.");
            }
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
