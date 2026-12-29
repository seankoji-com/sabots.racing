#if UNITY_EDITOR_OSX || UNITY_STANDALONE_OSX
using System;
using UnityEngine;

namespace TomTom
{
    // Keyboard and HUD for Play mode and the native Apple silicon build. The Web
    // edition has its own responsive HTML controls, lessons and replay viewer.
    internal sealed class MacSailing : IDisposable
    {
        readonly NativeHelm model;
        readonly bool verifying = false;
#if !UNITY_EDITOR
        readonly string captureDirectory;
        readonly MacTrial trial;
#endif
        int mode, command, difficulty, quality;
        bool paused;
        FleetFrame last;
        float[] hud => model.hud;
        static readonly KeyCode[] Keys = {
            KeyCode.LeftArrow,KeyCode.RightArrow,KeyCode.UpArrow,KeyCode.DownArrow,
            KeyCode.W,KeyCode.A,KeyCode.S,KeyCode.D,KeyCode.C,KeyCode.Q,KeyCode.E,KeyCode.Z,KeyCode.X
        };
        static readonly string[] Levels = { "Easy", "Normal", "Hard" };
        static readonly string[] Looks = { "Balanced", "Full reflections", "Fast" };
        static readonly string[] Courses = { "Dock", "Sprint", "Full river", "Free sail" };
        static readonly Color Navy = new Color(.026f,.102f,.177f,.94f);
        static readonly Color Water = new Color(.08f,.224f,.336f,.96f);
        static readonly Color White = new Color(.964f,.98f,1);
        static readonly Color Sky = new Color(.712f,.854f,.936f);
        static readonly Color Sun = new Color(1,.778f,.257f);
        GUIStyle label, strong;
        float width, height;

        public MacSailing(string script)
        {
            model = new NativeHelm(script);
#if !UNITY_EDITOR
            var args = Environment.GetCommandLineArgs();
            int measure = Array.IndexOf(args,"-tomtom-measure");
            if (measure >= 0)
            {
                trial = new MacTrial(args[measure+1]);
                Application.runInBackground = true;
                Choose(trial.Course);
            }
            int check = Array.IndexOf(args,"-tomtom-check");
            verifying = check >= 0 && check+1 < args.Length && System.IO.Path.IsPathRooted(args[check+1]);
            if (verifying)
            {
                // A CI window may not own the keyboard. Only the automated run
                // advances without focus. A sailor still gets pause-on-blur.
                Application.runInBackground = true;
                captureDirectory = args[check+1];
                Debug.Log("sabots.racing Mac starting 109-frame check on "+SystemInfo.graphicsDeviceName);
            }
#endif
        }

        public void Dispose() { model.Dispose(); }
        public void Pause()
        {
#if !UNITY_EDITOR
            if (trial != null) return;
#endif
            if (!verifying && mode != 0) paused = true;
        }

        void Choose(int which)
        {
            paused = false;
            command = which == 0 ? -1 : which;
        }

        public bool Step(FleetFrame frame)
        {
            int mask = 0;
#if !UNITY_EDITOR
            if (trial != null) mask = trial.Keys((int)frame.data[30]);
            else
#endif
            if (!verifying)
            {
                if (Input.GetKeyDown(KeyCode.Escape) && mode != 0) paused = !paused;
                if (Input.GetKeyDown(KeyCode.Return) && mode == 0) Choose(1);
                if (Input.GetKeyDown(KeyCode.R) && mode != 0) Choose(mode);
                if (Input.GetKeyDown(KeyCode.M)) Choose(0);
                if (Input.GetKeyDown(KeyCode.G)) quality = (quality+1)%3;
                for (int i=0;i<Keys.Length;i++) if (Input.GetKey(Keys[i])) mask |= 1<<i;
                if (Input.GetKey(KeyCode.Space)) mask |= 1<<8;
            }
#if !UNITY_EDITOR
            else mask = CheckInputs();
#endif
            if (paused) return false;
            if (command != 0) mode = Math.Max(0,command);
            float dt = verifying ? 1f/60 : Time.unscaledDeltaTime;
            model.Step(frame,dt,(float)Screen.width/Mathf.Max(1,Screen.height),mask,command,difficulty,quality);
            last = frame;
            command = 0;
            return true;
        }

        static void Panel(Rect area, Color colour, float radius = 12)
        {
            GUI.DrawTexture(area,Texture2D.whiteTexture,ScaleMode.StretchToFill,true,0,colour,0,radius);
        }

        void Text(Rect at, string text, int size, Color colour, bool bold = false, TextAnchor align = TextAnchor.MiddleLeft)
        {
            var style = bold ? strong : label;
            style.normal.textColor = colour;
            style.fontSize = size;
            style.alignment = align;
            GUI.Label(at,text,style);
        }

        bool Button(Rect at, string caption, bool selected = false)
        {
            Color face = selected ? Sun : Water;
            if (at.Contains(Event.current.mousePosition)) face = Color.Lerp(face,White,.16f);
            Panel(at,face,10);
            Text(at,caption,at.height < 40 ? 15 : 18,selected ? Navy : White,true,TextAnchor.MiddleCenter);
            return GUI.Button(at,GUIContent.none,GUIStyle.none);
        }

        public void Draw()
        {
            if (last == null) return;
            label ??= new GUIStyle(GUI.skin.label) { padding = new RectOffset(), wordWrap = false };
            strong ??= new GUIStyle(label) { fontStyle = FontStyle.Bold };
            var restore = GUI.matrix;
            float scale = Mathf.Max(.25f,Mathf.Min(Screen.width/960f,Screen.height/620f,1.35f));
            width = Screen.width/scale; height = Screen.height/scale;
            GUI.matrix = Matrix4x4.Scale(new Vector3(scale,scale,1));
            try
            {
                if (mode == 0) Dock();
                else
                {
                    Race();
                    if (paused || (hud[7] > 0 && (hud[7] == 1 || last.data[FleetFrame.FirstBoat+17] > 4.4f)))
                        Result();
                }
            }
            finally { GUI.matrix = restore; }
        }

        void Dock()
        {
            float x = 42, y = (height-478)*.5f;
            Panel(new Rect(x,y,354,478),Navy,21);
            x += 25; y += 24;
            Text(new Rect(x,y,305,23),"LANE COVE     /     SYDNEY",14,Sky,true);
            Text(new Rect(x-3,y+24,312,77),"sabots.racing",40,White,true);
            Panel(new Rect(x,y+99,299,5),Sun,2);
            Text(new Rect(x,y+119,295,28),"Choose a sail",18,White,true);
            if (Button(new Rect(x,y+158,304,50),"Sprint    ·    4 boats",true)) Choose(1);
            if (Button(new Rect(x,y+216,304,47),"Full river    ·    21 boats")) Choose(2);
            if (Button(new Rect(x,y+271,304,47),"Free sail")) Choose(3);
            Text(new Rect(x,y+332,304,22),"DIFFICULTY",13,Sky,true);
            for (int i=0;i<3;i++) if (Button(new Rect(x+104*i,y+361,96,36),Levels[i],difficulty == i)) difficulty = i;
            Text(new Rect(x,y+410,304,20),"G    Graphics    ·    "+Looks[quality],14,Sky);
        }

        static string Clock(float seconds)
        {
            int s = Mathf.Max(0,(int)seconds);
            return (s/60)+":"+(s%60).ToString("00");
        }

        void Race()
        {
            Panel(new Rect(19,18,234,90),Navy);
            string time = hud[1] > 0 ? "Start in " + Clock(Mathf.Ceil(hud[1])) : Clock(hud[2]);
            Text(new Rect(35,27,205,25),Courses[mode]+"    "+time,16,Sky,true);
            string place = mode == 3 ? "Solo" : (int)hud[4]+" / "+last.Boats;
            Text(new Rect(34,50,191,44),hud[3].ToString("0.0")+" kn    "+place,25,White,true);
            string stage = hud[15] == 2 ? "Shallow water" : mode == 3 ? (hud[6] < 3 ? "Gate " + (1+(int)hud[6]) : "Lost cap") :
                hud[15] != 0 ? "Return to start" : hud[5] == 0 ? "Start line" : hud[5] == 2 ? "Finish" :
                "Mark " + (1+(int)hud[6]%Mathf.Max(1,(int)hud[14]));
            if (hud[8] >= 0 && hud[7] == 0)
            {
                Panel(new Rect(width*.5f-135,18,270,65),Navy);
                Text(new Rect(width*.5f-135,24,270,26),stage+"    "+Mathf.RoundToInt(hud[8])+" m",18,White,true,TextAnchor.MiddleCenter);
                string direction = Mathf.Abs(hud[9]) < 5 ? "Straight ahead" :
                    Mathf.RoundToInt(Mathf.Abs(hud[9]))+"° " + (hud[9] < 0 ? "to port" : "to starboard");
                Text(new Rect(width*.5f-135,49,270,25),direction,15,Sun,true,TextAnchor.MiddleCenter);
            }
            Panel(new Rect(width-211,18,192,90),Navy);
            Text(new Rect(width-195,27,180,24),"Wind   "+Mathf.RoundToInt(last.Wind)+"°   "+last.Speed.ToString("0")+" kn",16,Sky,true);
            Text(new Rect(width-195,53,180,36),"Bow   "+Mathf.RoundToInt(hud[12]).ToString("000")+"°",22,White,true);
            string trim = hud[13] == 2 ? "Into wind" : hud[13] < 0 ? "Sheet in" : hud[13] > 0 ? "Ease sheet" : "Sail drawing";
            Panel(new Rect(19,height-78,180,59),Navy);
            Text(new Rect(36,height-72,160,24),trim,16,Sun,true);
            Text(new Rect(36,height-50,160,20),"Heel   "+Mathf.RoundToInt(hud[10])+"°",14,White);
            Panel(new Rect(width*.5f-255,height-78,510,59),Navy);
            Text(new Rect(width*.5f-255,height-73,510,24),"←   →    Steer      ↑   ↓    Sheet      Space    Centre rudder",16,White,true,TextAnchor.MiddleCenter);
            Text(new Rect(width*.5f-255,height-48,510,20),"W A S D   Lean     Q E   Look     R   Restart     Esc   Pause",14,Sky,false,TextAnchor.MiddleCenter);
            if (Button(new Rect(width-145,height-67,126,48),"Pause")) paused = true;
        }

        void Result()
        {
            Panel(new Rect(0,0,width,height),new Color(0,.04f,.11f,.32f),0);
            float x = (width-348)/2, y = (height-288)/2;
            Panel(new Rect(x,y,348,288),Navy,18);
            string headline = paused ? "Sailing paused" : hud[7] == 2 ? "Boat wrecked" : "Finished";
            Text(new Rect(x,y+18,348,44),headline,30,White,true,TextAnchor.MiddleCenter);
            Text(new Rect(x,y+61,348,31),Courses[mode]+"    ·    "+Clock(hud[2])+(mode==3 ? "" : "    ·    Place "+(int)hud[4]),17,Sky,true,TextAnchor.MiddleCenter);
            if (Button(new Rect(x+24,y+111,300,49),paused ? "Keep sailing" : "Race again",true))
            {
                if (paused) paused = false;
                else Choose(mode);
            }
            if (Button(new Rect(x+24,y+170,300,43),"Main menu")) Choose(0);
            if (Button(new Rect(x+24,y+224,300,38),"Graphics    ·    "+Looks[quality])) quality = (quality+1)%3;
        }

#if !UNITY_EDITOR
        int checks;
        float heading, pausedTick;
        int CheckInputs()
        {
            checks++;
            if (checks == 8) Choose(1);
            if (checks == 62) paused = true;
            if (checks == 67) paused = false;
            if (checks == 70) Choose(2);
            if (checks == 90) Choose(3);
            if (checks == 105) Choose(0);
            return checks >= 10 && checks < 60 ? 1 : 0;
        }

        public void CheckFrame(FleetFrame frame)
        {
            if (trial != null) { trial.Drawn(frame); return; }
            if (!verifying) return;
            if (checks == 9) heading = hud[12];
            if (checks == 61) pausedTick = frame.data[30];
            bool fail = (checks == 7 && !frame.Preview)
                || (checks == 60 && (frame.Boats != 4 || Mathf.Abs(heading-hud[12]) < 2))
                || (checks == 66 && frame.data[30] != pausedTick)
                || (checks == 80 && frame.Boats != 21)
                || (checks == 100 && (frame.Boats != 1 || frame.Marks != 13));
            if (fail) { Debug.LogError("Mac sailing check failed at "+checks); Application.Quit(1); return; }
            if (checks == 6 || checks == 57 || checks == 64 || checks == 81 || checks == 99)
            {
                string name = "Mac-"+(paused ? "Paused" : Courses[mode].Replace(" ","-"))+".png";
                ScreenCapture.CaptureScreenshot(System.IO.Path.Combine(captureDirectory,name));
            }
            if (checks == 109)
            {
                Debug.Log("sabots.racing Mac passed dock, helm, pause, Sprint, Full river and free sail on "+SystemInfo.graphicsDeviceName);
                Application.Quit(0);
            }
        }
#endif
    }
}
#endif
