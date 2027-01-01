using System.Collections.Generic;
using UnityEngine;

namespace TomTom
{
    internal sealed class Sabot
    {
        readonly SceneArt art;
        readonly Transform hull, boom, rudder, board, pennant;
        readonly Transform helm, crew;
        Transform rescue;
        readonly Material sail;
        readonly MeshRenderer[] sailors = new MeshRenderer[2];
        readonly Material[] kits = new Material[2];
        readonly MeshFilter[] bodies = new MeshFilter[2];
        readonly Part solo;
        readonly Part[] seats = new Part[2];
        readonly List<MeshRenderer> details = new List<MeshRenderer>();
        readonly List<(MeshRenderer renderer, Part part)> painted = new List<(MeshRenderer, Part)>();
        readonly MaterialPropertyBlock pose = new MaterialPropertyBlock();
        readonly MeshRenderer mask, cloth;
        readonly Transform[] lines = new Transform[6];
        readonly Transform[] yarns = new Transform[4];
        readonly int index;
        int entry = -1;
        float lastOpacity = -1;
        bool beyond, wasWrecked;
        bool? detailsVisible, riggingVisible;
        readonly int[] actorLayers = { -1, -1 };
        float lastClock, lean = -.42f, lastTack = -1, fill, side, flat;
        float brace, braceRate, surge, surgeRate, previousPace;
        float pitch, roll, pitchSpeed, rollSpeed, pressed, gust, flutter;
        public Transform Hull => hull;
        public float Pace { get; private set; }
        public bool Ghost { get; private set; }
        public bool Active => hull.gameObject.activeSelf;

        public Sabot(SceneArt art, int index, Mesh membrane, Mesh rope)
        {
            this.art = art;
            this.index = index;
            hull = SceneArt.Group("Sabot " + index, art.root);
            boom = SceneArt.Group("Gooseneck", hull);
            boom.localPosition = new Vector3(0,.66f,.86f);
            rudder = SceneArt.Group("Pintles", hull);
            rudder.localPosition = new Vector3(0,0,-1.25f);
            board = SceneArt.Group("Centreboard", hull);
            helm = SceneArt.Group("Helm", hull);
            crew = SceneArt.Group("Crew", hull);
            solo = art.data.Find("solo");
            foreach (var part in art.data.parts)
            {
                if (part.kind == "sailor")
                {
                    if (part == solo) continue;
                    int seat = part.name == "helm" ? 0 : 1;
                    seats[seat] = part;
                    var person = art.Material("Sailor");
                    kits[seat] = person;
                    person.mainTexture = art.data.Map(part.paint);
                    sailors[seat] = SceneArt.Draw(seat == 0 ? helm : crew, part.mesh, person);
                    bodies[seat] = sailors[seat].GetComponent<MeshFilter>();
                }
                else if (part.kind == "mask") mask = SceneArt.Draw(hull, part.mesh, art.mask, SceneArt.Detail);
                else if (part.kind == "paint" || part.kind == "solid")
                {
                    var parent = part.name == "rudder" ? rudder : part.name == "board" ? board : part.name == "boom" ? boom : hull;
                    var detail = part.kind == "solid" || part.name == "board";
                    var render = SceneArt.Draw(parent, part.mesh, art.Surface(part, 0), detail ? SceneArt.Detail : SceneArt.Fleet);
                    if (part.kind == "paint") painted.Add((render, part));
                    if (detail) details.Add(render);
                }
            }
            sail = art.Material("Sail");
            cloth = SceneArt.Draw(boom, membrane, sail, SceneArt.Fleet);
            var grey = art.Material("Paint");
            grey.SetColor("_Tint", new Color(.83f,.84f,.81f));
            for (int i = 0; i < 5; i++) lines[i] = SceneArt.Draw(hull, rope, grey, SceneArt.Detail).transform;
            var grip = art.data.Find("extension");
            lines[5] = SceneArt.Draw(hull, grip.mesh, art.Surface(grip), SceneArt.Detail).transform;
            if (index == 0)
            {
                var pennantPaint = art.Material("Signal");
                pennantPaint.SetColor("_Colour", new Color(.94f,.19f,.074f));
                pennantPaint.SetFloat("_Line",-1);
                pennant = SceneArt.Draw(hull, Flag(art), pennantPaint, SceneArt.Detail).transform;
                pennant.localPosition = new Vector3(0,3.98f,.86f);
                var red = art.Material("Signal");
                var green = art.Material("Signal");
                red.SetColor("_Colour", new Color(.96f,.16f,.13f));
                green.SetColor("_Colour", new Color(.08f,.66f,.29f));
                foreach (var yarn in new[] { red, green })
                {
                    yarn.renderQueue = SceneArt.BehindSails;
                    yarn.SetInt("_WriteDepth", 1);
                }
                for (int i = 0; i < yarns.Length; i++)
                    yarns[i] = SceneArt.Draw(boom, rope, i%2 == 0 ? red : green, SceneArt.Overlay).transform;
            }
        }

        void Dress(int id)
        {
            entry = id;
            var paint = art.data.fleet[entry];
            hull.name = paint.name;
            lastOpacity = -1;
            sail.mainTexture = art.data.Map(paint.sail);
            sail.SetTexture("_Ink", art.data.Map(paint.ink));
            kits[0].mainTexture = art.data.Map(paint.helm);
            kits[1].mainTexture = art.data.Map(paint.crew);
        }

        public void Hide()
        {
            if (Active) hull.gameObject.SetActive(false);
        }

        public void Apply(FleetFrame frame)
        {
            int k = FleetFrame.FirstBoat + index * FleetFrame.Stride;
            var f = frame.data;
            float t = frame.Clock, dt = Mathf.Clamp(t - lastClock, 0, .15f);
            lastClock = t;
            bool reset = frame.Reset || !Active || entry < 0;
            if (!Active) hull.gameObject.SetActive(true);
            int id = (int)f[k+14];
            if (id != entry) Dress(id);
            Ghost = f[k+18] > 0;
            float distance = (frame.Position(k) - frame.Eye).sqrMagnitude;
            bool near = index == 0 || frame.Preset == 1 || distance < (frame.Preset == 2 ? 380 : 1156);
            bool close = index == 0 || frame.Preset == 1 || distance < 260;
            bool twoUp = f[k+15] != 0;
            bool wreck = f[k+25] != 0;
            float capsize = f[k+16];
            Pace = f[k+9];
            // Keep the simulated heel separate from the smaller, delayed
            // response to the water. Substep the springs on slow displays.
            float pitchTarget = wreck ? f[k+5] : f[k+5] + Mathf.Rad2Deg*(.025f*Mathf.Clamp01(Pace/2.6f) - .045f*f[k+11]);
            float rollTarget = wreck ? 0 : f[k+21];
            if (index == 0 && !wreck && capsize == 0)
            {
                // A steep face under one shoulder lifts that rail first.
                Vector4 contact = frame.BowWave;
                float slap = contact.z*Mathf.Max(0,1-contact.w*5);
                pitchTarget += 2.4f*Mathf.Abs(slap);
                rollTarget += 1.8f*contact.y + 2.1f*slap;
            }
            if (reset || wreck)
            {
                brace = braceRate = surge = surgeRate = 0;
                pitch = pitchTarget;
                roll = rollTarget;
                pitchSpeed = rollSpeed = 0;
            }
            else if (dt > 0)
            {
                int steps = Mathf.Max(1,Mathf.CeilToInt(dt*60-.001f));
                float step = dt/steps;
                // Inertial response at the hips. Heel, rudder load and a
                // slowing bow move the upper body while feet stay planted.
                float acceleration = Mathf.Clamp((Pace-previousPace)/dt,-4,4);
                float forward = Mathf.Clamp(-.033f*acceleration-.002f*pitchSpeed,-.13f,.13f);
                float lateral = Mathf.Clamp(.002f*rollSpeed+.003f*f[k+4]
                    + .012f*f[k+7]*Pace*Pace,-.15f,.15f);
                for (int i = 0; i < steps; i++)
                {
                    braceRate += (76*(lateral-brace)-12*braceRate)*step;
                    surgeRate += (88*(forward-surge)-13*surgeRate)*step;
                    brace += braceRate*step;
                    surge += surgeRate*step;
                    rollSpeed += (22*(rollTarget-roll)-4.2f*rollSpeed)*step;
                    pitchSpeed += (34*(pitchTarget-pitch)-6.5f*pitchSpeed)*step;
                    roll += rollSpeed*step;
                    pitch += pitchSpeed*step;
                }
            }
            previousPace = Pace;
            var rotation = Quaternion.Euler(0,f[k+3],-f[k+4]) * Quaternion.Euler(-pitch,0,roll);
            hull.SetPositionAndRotation(frame.Position(k), rotation);
            if (reset || wasWrecked)
            {
                boom.localPosition = new Vector3(0,.66f,.86f);
                rudder.localPosition = new Vector3(0,0,-1.25f);
            }
            wasWrecked = wreck;
            boom.localRotation = Quaternion.Euler(0, -f[k+6], 0);
            rudder.localRotation = Quaternion.Euler(0, -35 * f[k+7], 0);
            board.localPosition = Vector3.up * (.45f * f[k+8]);
            float weight = f[k+10], tack = f[k+12];
            lean = reset ? weight : Mathf.Lerp(lean, weight, 1 - Mathf.Exp(-10*dt));
            if (Mathf.Abs(lean) > .06f) lastTack = Mathf.Sign(lean);
            else if (reset) lastTack = tack;
            float hike = Mathf.SmoothStep(0,1,Mathf.InverseLerp(.5f,.95f,Mathf.Abs(lean)));
            float duck = 1-Mathf.SmoothStep(0,1,Mathf.InverseLerp(.04f,.40f,Mathf.Abs(lean)));
            hike *= 1-capsize;
            duck *= 1-capsize;
            float wind = wreck ? frame.Speed/9 : f[k+22];
            float windFrom = f[k+23];
            if (!wreck)
            {
                // Air velocity relative to the moving mast. Boat speed is
                // metres per second, local wind is in multiples of nine knots.
                float relative = (windFrom-f[k+3])*Mathf.Deg2Rad;
                float across = wind*Mathf.Sin(relative);
                float along = wind*Mathf.Cos(relative) + Pace/(9*.514444f);
                wind = Mathf.Sqrt(across*across+along*along);
                if (index == 0) windFrom = f[k+3]+Mathf.Atan2(across,along)*Mathf.Rad2Deg;
            }
            pressed = reset ? wind : Mathf.Lerp(pressed,wind,1-Mathf.Exp(-3.2f*dt));
            gust = reset ? 0 : Mathf.Lerp(gust,Mathf.Max(0,wind-pressed),1-Mathf.Exp(-9*dt));
            float pressure = Mathf.Clamp(pressed-1+1.6f*gust,-.5f,.5f);
            float flap = Mathf.Abs(f[k+13]);
            flutter = reset ? flap : Mathf.Lerp(flutter,flap,1-Mathf.Exp(-5*dt));
            float leeward = Mathf.Clamp(f[k+6]/6.88f,-1,1) * (f[k+13] < 0 ? .3f : 1);
            float full = Mathf.Abs(f[k+19]), tight = f[k+19] < 0 ? 1 : 0;
            side = reset ? leeward : Mathf.Lerp(side,leeward,1-Mathf.Exp(-7*dt));
            fill = reset ? full : Mathf.Lerp(fill,full,1-Mathf.Exp(-4.5f*dt));
            flat = reset ? tight : Mathf.Lerp(flat,tight,1-Mathf.Exp(-4*dt));
            float sheet = wreck ? 0 : f[k+20];
            float depth = side*(.032f+.151f*fill)*(1-.5f*flat)*(1+.42f*pressure);
            float twist = side*(.05f+(.17f*fill+.16f*sheet)*(1-.7f*flat)+.34f*pressure*fill);
            if (index == 0) sail.SetVector("_Ahead", frame.Ahead);
            sail.SetVector("_Belly",new Vector4(depth,flutter*wind,t,twist));
            float opacity = Ghost ? .32f : index == 0 ? 1 : Visibility(frame, hull.position);
            bool ahead = distance > (frame.Position(FleetFrame.FirstBoat) - frame.Eye).sqrMagnitude;
            if (lastOpacity != opacity || beyond != ahead)
            {
                bool repaint = lastOpacity < 0 || (lastOpacity < 1) != (opacity < 1) || beyond != ahead;
                sail.SetFloat("_Opacity", opacity);
                cloth.gameObject.layer = Ghost ? 0 : SceneArt.Fleet;
                pose.SetFloat("_Opacity", opacity);
                if (repaint)
                {
                    for (int seat = 0; seat < sailors.Length; seat++)
                    {
                        var fabric = opacity < 1 ? art.Faded(kits[seat], ahead) : kits[seat];
                        fabric.mainTexture = kits[seat].mainTexture;
                        sailors[seat].sharedMaterial = fabric;
                    }
                }
                foreach (var part in painted)
                {
                    if (repaint)
                    {
                        var mat = art.Surface(part.part, entry);
                        if (part.part.name != "board") part.renderer.gameObject.layer = Ghost ? 0 : SceneArt.Fleet;
                        part.renderer.sharedMaterial = opacity < 1 ? art.Faded(mat, ahead) : mat;
                    }
                    part.renderer.SetPropertyBlock(opacity < 1 ? pose : null);
                }
                lastOpacity = opacity;
                beyond = ahead;
            }
            bool showDetails = near && opacity > .9f;
            if (detailsVisible != showDetails)
            {
                foreach (var part in details) part.enabled = showDetails;
                detailsVisible = showDetails;
            }
            mask.enabled = opacity > .96f && !wreck;
            for (int seat = 0; seat < 2; seat++)
            {
                bool show = (seat == 0 || twoUp) && opacity > .025f;
                var actor = sailors[seat];
                actor.enabled = show;
                if (!show) continue;
                var role = twoUp ? seats[seat] : solo;
                var mesh = index == 0 || frame.Preset == 1 || distance < 56 ? role.mesh : role.distant;
                if (bodies[seat].sharedMesh != mesh) bodies[seat].sharedMesh = mesh;
                int layer = distance > 220 && frame.Preset != 1 ? SceneArt.Detail : Ghost ? 0 : SceneArt.Fleet;
                if (actorLayers[seat] != layer)
                {
                    actor.gameObject.layer = layer;
                    actorLayers[seat] = layer;
                }
                var model = seat == 0 ? helm : crew;
                model.localScale = new Vector3(-lastTack, 1, 1);
                float breathe = .015f * Mathf.Sin(2.4f*t + 3.6f*seat + index);
                model.SetLocalPositionAndRotation(new Vector3(0,0,.18f*f[k+11]),
                    Quaternion.Euler(1.2f * Mathf.Sin(t*2.54f+seat), 0, breathe*50));
                if (capsize > 0 && !wreck)
                {
                    // Keep the heads just clear of the river as the hull rolls under them.
                    var upright = Quaternion.Euler(0,f[k+3],0);
                    var swim = new Vector3(.91f*Mathf.Sign(f[k+4])-.42f*lastTack,
                        -.81f+.04f*Mathf.Sin(t*5+seat), twoUp ? seat*.3f : 0);
                    model.SetPositionAndRotation(Vector3.Lerp(model.position,hull.position+upright*swim,capsize),
                        Quaternion.Slerp(model.rotation,upright,capsize));
                }
                float response = (1-capsize)*(1-duck)*(seat == 0 ? 1 : .81f);
                pose.SetVector("_Pose", new Vector4(hike, duck, lastTack*brace*response, surge*response));
                actor.SetPropertyBlock(pose);
            }
            if (index == 0)
            {
                pennant.gameObject.SetActive(!wreck);
                // It trails the apparent wind, independent of mast roll.
                pennant.rotation = Quaternion.Euler(0,windFrom+180,0);
                Shader.SetGlobalFloat("_RibbonWind",wind);
            }
            bool rigged = close && opacity > .9f && !wreck;
            if (riggingVisible != rigged)
            {
                for (int i = 0; i < lines.Length; i++) lines[i].gameObject.SetActive(rigged);
                riggingVisible = rigged;
            }
            if (rigged)
            {
                var lower = new Vector3(0,.31f,twoUp ? -.96f : -.12f);
                var block = boom.localPosition + boom.localRotation * new Vector3(0,-.052f,twoUp ? -1.78f : -.85f);
                Cord(lines[0], lower, block, .009f);
                Cord(lines[1], lower + Vector3.right*.03f, block + Vector3.right*.025f, .008f);
                Cord(lines[2], new Vector3(.57f,.335f,-.88f), lower, .007f);
                Cord(lines[3], new Vector3(-.57f,.335f,-.88f), lower, .007f);
                Cord(lines[4], new Vector3(0,.31f,.86f), boom.localPosition + boom.localRotation * new Vector3(0,-.03f,-.56f), .008f);
                Vector3 pivot = rudder.localPosition + rudder.localRotation * new Vector3(0,.43f,.72f);
                Vector3 hand = new Vector3(.28f*lastTack,.54f,-.55f+.13f*f[k+11]);
                lines[5].SetLocalPositionAndRotation(pivot, Quaternion.LookRotation(hand-pivot));
                lines[5].localScale = new Vector3(1,1,Mathf.Clamp((hand-pivot).magnitude+.08f,.12f,.7f)/.7f);
            }
            if (index == 0)
            {
                for (int i = 0; i < 4; i++)
                {
                    float h = i < 2 ? .28f : .7f, chord = 1.86f - 1.73f*h + .09f*Mathf.Sin(Mathf.PI*h);
                    var at = new Vector3((.93f*depth+.31f*twist*Mathf.Pow(h,1.3f))*chord + (i%2 == 0 ? -.024f : .024f),
                        .016f+h*3, -.028f-.31f*chord);
                    Cord(yarns[i], at, at + new Vector3(.035f*Mathf.Sin(18*t+i), -.025f + (.018f+.12f*flutter)*Mathf.Cos(11*t+i), -.19f), .014f);
                }
            }
            if (wreck) Wreck(frame,k,twoUp);
            else if (rescue && rescue.gameObject.activeSelf) rescue.gameObject.SetActive(false);
        }

        // Absolute time makes scrubbing a replay reversible, including the rescue.
        void Wreck(FleetFrame frame, int k, bool twoUp)
        {
            var f = frame.data;
            float age = f[k+17];
            bool ferry = f[k+25] == 2;
            var at = new Vector3(f[k+20],0,f[k+21]);
            var before = Quaternion.Euler(0,f[k+22],0);
            var push = new Vector3(f[k+23],0,f[k+24]);
            var across = new Vector3(push.z,0,-push.x);
            float approach = 1.7f*Mathf.Pow(Mathf.Max(0,5.5f-age),2);
            float departure = 2.7f*Mathf.Pow(Mathf.Max(0,age-8),2);
            var rib = at + 7.6f*push + (approach-departure)*across + Vector3.up*(.032f*Mathf.Sin(age*4));
            var facing = Quaternion.LookRotation(-across);
            if (ferry && age >= 1 && age < 11)
            {
                if (!rescue) rescue = art.Prop("rescue",hull);
                rescue.gameObject.SetActive(true);
                rescue.SetPositionAndRotation(rib,facing);
            }
            else if (rescue) rescue.gameObject.SetActive(false);
            float Toss(Transform part, Vector3 offset, float velocity, float along, float side, float turns, float afloat)
            {
                float flight = (velocity+Mathf.Sqrt(velocity*velocity+19.6f*offset.y))/9.8f;
                float u = Mathf.Min(age,flight);
                var pos = at + before*offset + (along*push+side*across)*u;
                pos.y = age < flight ? pos.y + velocity*u - 4.9f*u*u : afloat+.04f*Mathf.Sin(frame.Clock*2+turns);
                part.SetPositionAndRotation(pos,before*Quaternion.Euler(360*turns*u/flight,0,0));
                return age-flight;
            }
            if (Toss(boom,new Vector3(0,.66f,.86f),5,1.6f,-1.4f,1,.06f) >= 0) boom.rotation = before*Quaternion.Euler(0,26,90);
            if (Toss(rudder,new Vector3(0,.1f,-1.25f),6.5f,-1.2f,2.6f,3,.02f) >= 0) rudder.rotation = before*Quaternion.Euler(0,65,90);
            for (int i = 0; i < (twoUp ? 2 : 1); i++)
            {
                bool second = i == 1;
                var person = second ? crew : helm;
                float up = second ? 10 : 8.5f, flight = 2*up/9.8f;
                float side = second ? -1 : 1.1f;
                float wet = Toss(person,Vector3.zero,up,ferry ? 6.14f/flight : second ? 1.7f : 2.4f,
                    ferry ? -side/flight : second ? -2 : 1.5f,second ? 2.5f : 2,-.22f);
                if (wet < 0) continue;
                if (ferry)
                {
                    float board = Mathf.SmoothStep(0,1,(age-(second ? 6.3f : 5.5f))/1.6f);
                    float lift = Mathf.Sin(Mathf.PI*board);
                    var seat = new Vector3(-1.46f+.22f*board+.59f*Mathf.SmoothStep(0,1,Mathf.InverseLerp(.44f,.94f,board)),
                        -.21f+.78f*board+.58f*lift, approach-side);
                    person.SetPositionAndRotation(rib+facing*seat,facing*Quaternion.Euler(-26*lift,-90-35*board,0));
                    if (age >= 11) sailors[i].enabled = false;
                }
                else
                {
                    float swim = Mathf.SmoothStep(0,1,(wet-.3f)/1.5f);
                    float climb = Mathf.SmoothStep(0,1,(wet-1.8f)/.9f);
                    var right = new Vector3(hull.right.x,0,hull.right.z).normalized * (second ? -1 : 1);
                    var goal = hull.position + right*(.8f-.55f*climb) + Vector3.up*(-.52f+.7f*climb);
                    var pos = Vector3.Lerp(person.position,goal,swim);
                    pos.y += .13f*Mathf.Sin(climb*Mathf.PI) + .035f*Mathf.Sin(6*wet)*(1-climb);
                    person.SetPositionAndRotation(pos,Quaternion.LookRotation(-right)*Quaternion.Euler(24*Mathf.Sin(swim*Mathf.PI),180*climb,0));
                }
            }
        }

        // A boat between the player and lens must not hide the helm in a crowded start.
        static float Visibility(FleetFrame frame, Vector3 rival)
        {
            var eye = frame.Eye;
            var toPlayer = frame.Position(FleetFrame.FirstBoat) - eye;
            var toRival = rival - eye;
            float visible = Mathf.SmoothStep(0,1,Mathf.InverseLerp(3.3f,5.9f,toRival.magnitude));
            toPlayer.y = toRival.y = 0;
            if (Vector3.Dot(toPlayer,toRival) <= 0) return visible;
            float beside = Mathf.Abs(Vector3.Cross(toRival,toPlayer).y) / Mathf.Max(.01f,toPlayer.magnitude);
            float offset = Mathf.SmoothStep(0,1,Mathf.InverseLerp(.7f,1.9f,beside));
            float front = Mathf.SmoothStep(0,1,Mathf.InverseLerp(1,2.6f,toPlayer.magnitude-toRival.magnitude));
            return Mathf.Min(visible,1-.78f*front*(1-offset));
        }

        static void Cord(Transform cord, Vector3 a, Vector3 b, float radius)
        {
            var diff = b-a;
            cord.SetLocalPositionAndRotation(a, Quaternion.LookRotation(diff));
            cord.localScale = new Vector3(radius,radius,Mathf.Max(.001f,diff.magnitude));
        }

        public static Mesh MakeCord(SceneArt art)
        {
            var p = new Vector3[10];
            var t = new int[24];
            for (int i = 0; i <= 4; i++)
            {
                float angle = i*Mathf.PI*.5f;
                p[i*2] = new Vector3(Mathf.Sin(angle), Mathf.Cos(angle), 0);
                p[i*2+1] = p[i*2] + Vector3.forward;
                if (i == 4) break;
                int a = 2*i, v = 6*i;
                t[v] = a; t[v+1] = a+1; t[v+2] = a+2;
                t[v+3] = a+2; t[v+4] = a+1; t[v+5] = a+3;
            }
            var mesh = art.Own(new Mesh { name = "Rigging", vertices = p, triangles = t });
            mesh.RecalculateNormals();
            return mesh;
        }

        static Mesh Flag(SceneArt art)
        {
            var p = new List<Vector3>(); var t = new List<int>(); var uv = new List<Vector2>();
            for (int i = 0; i <= 16; i++)
            {
                float u = i/16f;
                float width = .185f-u*.045f-Mathf.Max(0,u-.75f)*.53f;
                p.Add(new Vector3(0,width*.5f,u)); p.Add(new Vector3(0,-width*.5f,u));
                uv.Add(new Vector2(u,1)); uv.Add(new Vector2(u,0));
                int a = i*2;
                if (i < 16) t.AddRange(new[] { a,a+1,a+2,a+2,a+1,a+3 });
            }
            var mesh = art.Own(new Mesh { name = "Wind ribbon", vertices = p.ToArray(), uv = uv.ToArray(), triangles = t.ToArray() });
            mesh.bounds = new Bounds(Vector3.forward*.5f, Vector3.one*2);
            return mesh;
        }

        public static Mesh Sail(SceneArt art)
        {
            const int n = 16, m = 27;
            var p = new Vector3[(n+1)*(m+1)];
            var uv = new Vector2[p.Length];
            var t = new int[6*n*m];
            for (int j = 0; j <= m; j++)
            {
                float v = (float)j/m, chord = Mathf.Lerp(1.86f,.13f,v) + .09f*Mathf.Sin(Mathf.PI*v);
                for (int i = 0; i <= n; i++)
                {
                    float u = (float)i/n;
                    int a = j*(n+1)+i;
                    p[a] = new Vector3(0,.016f + 3*v,-.028f - chord*u);
                    uv[a] = new Vector2(1-u*chord/1.95f, 3*v/3.1f);
                    if (i == n || j == m) continue;
                    int k = 6*(j*n+i);
                    t[k] = a; t[k+1] = a+1; t[k+2] = a+n+1;
                    t[k+3] = a+n+1; t[k+4] = a+1; t[k+5] = a+n+2;
                }
            }
            return art.Own(new Mesh { name = "Mainsail", vertices = p, uv = uv, triangles = t,
                bounds = new Bounds(new Vector3(0,1.5f,-.95f), new Vector3(1,3.4f,2.25f)) });
        }
    }
}
