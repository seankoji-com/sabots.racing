using System.Collections.Generic;
using UnityEngine;

namespace TomTom
{
    internal sealed class Cove
    {
        readonly SceneArt art;
        readonly List<Mooring> boats = new List<Mooring>();
        readonly Transform[] traffic = new Transform[3];
        readonly Transform[] marks = new Transform[FleetFrame.MaxMarks];
        readonly int[] kinds = new int[FleetFrame.MaxMarks];
        readonly Transform[] rowers = new Transform[2];
        readonly Material[] strokes = new Material[2];
        readonly Transform[] stars = new Transform[8];
        readonly Transform target, stripe;
        readonly Transform fish;
        readonly Transform[] rings = new Transform[2];
        readonly Material[] ringPaint = new Material[2];
        readonly Material stripePaint;
        readonly Transform[] birds = new Transform[7];
        readonly Transform[] wings = new Transform[14];
        readonly Mesh marker, feather;

        sealed class Mooring
        {
            public Vector3 position;
            public Quaternion facing;
            public float phase, size;
            public Mesh close, far;
            public MeshFilter filter;
            public Transform transform;
        }

        public Cove(SceneArt art)
        {
            this.art = art;
            fish = art.Prop("mullet",art.root);
            for (int i = 0; i < 2; i++)
            {
                var mat = ringPaint[i] = art.Faded(art.Material("Paint"));
                rings[i] = SceneArt.Draw(art.root,art.data.Find("splash").mesh,mat,SceneArt.Overlay).transform;
            }
            var bank = SceneArt.Group("Lane Cove", art.root);
            foreach (var part in art.data.parts)
            {
                if (part.kind == "yacht" && part.moorings.Length > 0)
                {
                    var far = art.data.Find(part.name + "-far");
                    foreach (var basis in part.moorings)
                    {
                        var drawing = SceneArt.Draw(bank, far.mesh, art.Surface(part));
                        var anchor = basis.GetColumn(3);
                        var pose = drawing.transform;
                        pose.localScale = basis.lossyScale;
                        pose.position = anchor;
                        pose.rotation = basis.rotation;
                        boats.Add(new Mooring { position = anchor, facing = pose.rotation, transform = pose,
                            phase = .123f * anchor.x + .62f * anchor.z, size = pose.localScale.z,
                            far = far.mesh, close = part.mesh, filter = drawing.GetComponent<MeshFilter>() });
                    }
                }
                if (part.kind == "bank" || part.kind == "ground" || part.kind == "canopy")
                    SceneArt.Draw(bank, part.mesh, art.Surface(part));
            }
            marker = art.Own(new Mesh { name = "Next mark", vertices = new[] {
                new Vector3(-.46f,.42f,0), new Vector3(0,.18f,0), new Vector3(.46f,.42f,0),
                new Vector3(0,-.28f,0) }, triangles = new[] { 0,1,3, 1,2,3 } });
            target = SceneArt.Draw(art.root, marker, art.arrow, SceneArt.Overlay).transform;
            stripePaint = art.Material("Signal");
            stripePaint.SetFloat("_Line", 1);
            var line = art.Own(new Mesh { name = "Starting line", vertices = new[] {
                new Vector3(-.5f,0,-.5f), new Vector3(.5f,0,-.5f),
                new Vector3(.5f,0,.5f), new Vector3(-.5f,0,.5f) },
                uv = new[] { Vector2.zero, Vector2.right, Vector2.one, Vector2.up },
                triangles = new[] { 0,1,2, 0,2,3 } });
            stripe = SceneArt.Draw(art.root, line, stripePaint, SceneArt.Overlay).transform;
            for (int i = 0; i < 3; i++)
            {
                traffic[i] = art.Prop(i == 0 ? "speedboat" : i == 1 ? "cruiser" : "rivercat", bank);
                traffic[i].gameObject.SetActive(false);
            }
            for (int i = 0; i < rowers.Length; i++) rowers[i] = Scull(bank, i);
            feather = art.Own(new Mesh { name = "Gull", vertices = new[] {
                new Vector3(0,0,-.05f), new Vector3(.23f,.12f,-.07f), new Vector3(.62f,.12f,-.15f),
                new Vector3(.25f,.14f,.085f), new Vector3(0,0,.13f) }, triangles = new[] {0,1,3,0,3,4,1,2,3} });
            feather.RecalculateNormals();
            for (int i = 0; i < birds.Length; i++)
            {
                var bird = birds[i] = SceneArt.Group("Silver gull", bank);
                wings[2*i] = SceneArt.Draw(bird, feather, art.rope, SceneArt.Detail).transform;
                wings[2*i+1] = SceneArt.Draw(bird, feather, art.rope, SceneArt.Detail).transform;
                wings[2*i+1].localScale = new Vector3(-1,1,1);
            }
        }

        Transform Scull(Transform parent, int lane)
        {
            var shell = SceneArt.Group("Quad scull", parent);
            var motion = strokes[lane] = art.Material("Oar");
            for (int i = 0; i < 7; i++)
            {
                var part = art.data.Find("quad" + lane + "_" + i);
                SceneArt.Draw(shell, part.mesh, i < 3 ? art.Surface(part) : motion, i == 0 || i == 4 ? 0 : SceneArt.Detail);
            }
            return shell;
        }

        static string Flag(int kind)
        {
            switch (kind)
            {
                case -1: return "finish";
                case 0: return "start";
                case -6: return "gate";
                case -7: return "gate-later";
                case -8: return "ball";
                case -9: return "ball-later";
                case -10: return "cap";
                case -11: return "cap-later";
                case -12: return "orange";
                case -13: return "yellow";
                default: return "mark" + kind;
            }
        }

        public void Update(FleetFrame frame, Camera camera, int number)
        {
            var f = frame.data;
            float t = frame.Clock;
            int jump = FleetFrame.Fish;
            fish.gameObject.SetActive(f[jump] > 0);
            if (f[jump] > 0)
                fish.SetPositionAndRotation(frame.Position(jump+1),new Quaternion(f[jump+4],f[jump+5],f[jump+6],f[jump+7]));
            for (int i = 0; i < 2; i++)
            {
                int k = jump+8+4*i;
                rings[i].gameObject.SetActive(f[k] > 0);
                if (f[k] <= 0) continue;
                rings[i].position = frame.Position(k+1);
                rings[i].localScale = Vector3.one*f[k];
                ringPaint[i].SetFloat("_Opacity",.8f*Mathf.Clamp01((1.2f-f[k])/1.08f));
            }
            // Swing each yacht on its actual mooring. Distant boats keep their mast silhouettes.
            float range = frame.Preset == 2 ? 45 : frame.Preset == 1 ? 180 : 85;
            for (int i = 0; i < boats.Count; i++)
            {
                var boat = boats[i];
                float distance = (boat.position - frame.Eye).sqrMagnitude;
                if ((number + i) % 12 == 0 || frame.Reset)
                {
                    Mesh detail = distance < range * range ? boat.close : boat.far;
                    if (boat.filter.sharedMesh != detail) boat.filter.sharedMesh = detail;
                }
                if (distance > 16000 && (number + i) % 15 != 0) continue;
                var phase = t * .93f + boat.phase;
                var turn = Quaternion.Euler(.48f * Mathf.Sin(phase), 3 * Mathf.Sin(phase * .21f), .63f * Mathf.Cos(phase));
                boat.transform.SetPositionAndRotation(boat.position + Vector3.up * (.045f * Mathf.Sin(phase)), boat.facing * turn);
            }
            for (int i = 0; i < marks.Length; i++)
            {
                if (i >= frame.Marks)
                {
                    if (marks[i] && marks[i].gameObject.activeSelf) marks[i].gameObject.SetActive(false);
                    continue;
                }
                int j = FleetFrame.FirstMark + i * 4, kind = (int)f[j+3];
                if (marks[i] == null || kinds[i] != kind)
                {
                    if (marks[i]) Object.Destroy(marks[i].gameObject);
                    kinds[i] = kind;
                    marks[i] = art.Prop(Flag(kind), art.root);
                }
                var mark = marks[i];
                if (!mark.gameObject.activeSelf) mark.gameObject.SetActive(true);
                float bearing = kind == -8 || kind == -9 ? t*14.3f + i*57.3f : frame.Wind + 90;
                mark.SetPositionAndRotation(frame.Position(j), Quaternion.Euler(1.7f*Mathf.Sin(t+i), bearing, 3*Mathf.Cos(t*1.33f+i)));
            }
            float age = f[FleetFrame.Burst+2];
            for (int i = 0; i < stars.Length; i++)
            {
                if (age <= 0 || age >= .85f)
                {
                    if (stars[i] && stars[i].gameObject.activeSelf) stars[i].gameObject.SetActive(false);
                    continue;
                }
                if (!stars[i]) stars[i] = art.Prop("star",art.root);
                var star = stars[i];
                star.gameObject.SetActive(true);
                float a = i*Mathf.PI/4;
                star.SetPositionAndRotation(new Vector3(f[FleetFrame.Burst]+2.8f*age*Mathf.Sin(a),
                    4*age-3.5f*age*age, f[FleetFrame.Burst+1]+2.8f*age*Mathf.Cos(a)),
                    Quaternion.Euler(0,(t*3+i)*Mathf.Rad2Deg,0));
                star.localScale = Vector3.one * (1-age/.85f);
            }
            target.gameObject.SetActive(f[18] > 0);
            if (f[18] > 0)
            {
                var pos = new Vector3(f[16], 2.22f + .13f * Mathf.Sin(t*3), f[17]);
                target.SetPositionAndRotation(pos, camera.transform.rotation);
                target.localScale = Vector3.one * Mathf.Clamp((pos - frame.Eye).magnitude * .046f, .6f, 6);
            }
            stripe.gameObject.SetActive(f[19] != 0);
            if (f[19] != 0)
            {
                var a = new Vector3(f[20],.085f,f[21]);
                var b = new Vector3(f[22],.085f,f[23]);
                stripe.SetPositionAndRotation(.5f*(a+b), Quaternion.LookRotation(b-a));
                stripe.localScale = new Vector3(.7f,1,(b-a).magnitude);
                stripePaint.SetFloat("_Line", f[19]);
            }
            for (int i = 0; i < traffic.Length; i++)
            {
                var craft = traffic[i];
                bool active = frame.Traffic == i + 1;
                if (craft.gameObject.activeSelf != active) craft.gameObject.SetActive(active);
                if (active) craft.SetPositionAndRotation(new Vector3(f[25], .05f*Mathf.Sin(4*t), f[26]), Quaternion.Euler(i==2 ? -.3f : -2, f[27], 0));
            }
            for (int i = 0; i < rowers.Length; i++)
            {
                int j = FleetFrame.FirstRower + 4*i;
                var quad = rowers[i];
                float phase = f[j+3];
                var position = new Vector3(f[j], .02f*Mathf.Sin(phase), f[j+1]);
                bool show = phase >= 0 && (position-frame.Eye).sqrMagnitude < 260*260;
                if (quad.gameObject.activeSelf != show) quad.gameObject.SetActive(show);
                if (!show) continue;
                quad.SetPositionAndRotation(position, Quaternion.Euler(0,f[j+2],0));
                strokes[i].SetFloat("_Phase",phase);
            }
            for (int i = 0; i < birds.Length; i++)
            {
                var bird = birds[i];
                var phase = .17f*t + 2.39f*i;
                bird.SetPositionAndRotation(new Vector3(29 + 32*Mathf.Sin(phase), 7 + 3*Mathf.Sin(1.7f*phase+i), -11+38*Mathf.Cos(phase)),
                    Quaternion.Euler(0,90 + phase*Mathf.Rad2Deg, -14));
                float flap = Mathf.Sin(phase*55) * Mathf.Clamp01(2*Mathf.Cos(phase*4)) * 32;
                wings[2*i].localRotation = Quaternion.Euler(0,0,flap);
                wings[2*i+1].localRotation = Quaternion.Euler(0,0,-flap);
            }
        }
    }
}
