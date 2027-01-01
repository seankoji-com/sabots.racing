using System.Collections.Generic;
using UnityEngine;

namespace TomTom
{
    internal sealed class Cove
    {
        readonly SceneArt art;
        readonly List<Mooring> boats = new List<Mooring>();
        readonly Transform[] guests = new Transform[2];
        public Vector3 NearestParty { get; private set; }
        public float PartyRange { get; private set; }
        readonly Transform[] traffic = new Transform[3];
        readonly Transform[] marks = new Transform[FleetFrame.MaxMarks];
        readonly int[] kinds = new int[FleetFrame.MaxMarks];
        readonly Transform[] stars = new Transform[8];
        readonly Transform target, stripe;
        readonly Material stripePaint;
        readonly Mesh marker;

        sealed class Mooring
        {
            public Vector3 position;
            public Quaternion facing;
            public float phase, size;
            public Mesh close, far;
            public MeshFilter filter;
            public Transform transform, party;
        }

        public Cove(SceneArt art)
        {
            this.art = art;
            var bank = SceneArt.Group("Lane Cove", art.root);
            foreach (var part in art.data.parts)
            {
                if (part.kind == "yacht" && part.moorings.Length > 0)
                {
                    var far = art.data.Find(part.name + "-far");
                    int berth = 0;
                    foreach (var basis in part.moorings)
                    {
                        var drawing = SceneArt.Draw(bank, far.mesh, art.Surface(part));
                        var anchor = basis.GetColumn(3);
                        var pose = drawing.transform;
                        pose.localScale = basis.lossyScale;
                        pose.position = anchor;
                        pose.rotation = basis.rotation;
                        Transform party = null;
                        // Same order as partyBerth in src/sim/party.ts.
                        int index = berth++;
                        if (index % 10 == 1 && index + 3 < part.moorings.Length)
                        {
                            bool motor = part.name == "yachts-cruisers";
                            party = art.Prop(motor ? "deck-party" : "deck-pair", pose);
                            party.localPosition = motor ? new Vector3(0,.148f,-.326f) : new Vector3(0,.123f,-.398f);
                            party.gameObject.SetActive(false);
                        }
                        boats.Add(new Mooring { party = party, position = anchor, facing = pose.rotation, transform = pose,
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
            stripePaint.renderQueue = SceneArt.BehindSails;
            stripePaint.SetInt("_Where", (int)UnityEngine.Rendering.CompareFunction.Equal);
            var line = art.Own(new Mesh { name = "Starting line", vertices = new[] {
                new Vector3(-.5f,0,-.5f), new Vector3(.5f,0,-.5f),
                new Vector3(.5f,0,.5f), new Vector3(-.5f,0,.5f) },
                uv = new[] { Vector2.zero, Vector2.right, Vector2.one, Vector2.up },
                triangles = new[] { 0,1,2, 0,2,3 } });
            stripe = SceneArt.Draw(art.root, line, stripePaint, SceneArt.Overlay).transform;
            for (int i = 0; i < 3; i++)
            {
                traffic[i] = art.Prop(i == 0 ? "speedboat" : i == 1 ? "cruiser" : "rivercat", bank);
                if (i < 2)
                {
                    guests[i] = art.Prop(i == 0 ? "deck-pair" : "deck-party", traffic[i]);
                    guests[i].localPosition = i == 0 ? new Vector3(0,.24f,-1.53f) : new Vector3(0,.62f,-2.93f);
                }
                traffic[i].gameObject.SetActive(false);
            }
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

        void Dance(Transform crew, float scale, Vector3 position, FleetFrame frame)
        {
            float d = (position - frame.Eye).sqrMagnitude;
            bool visible = d < 110 * 110;
            if (crew.gameObject.activeSelf != visible) crew.gameObject.SetActive(visible);
            if (!visible) return;
            crew.localScale = Vector3.one * scale;
            if (d < PartyRange)
            {
                PartyRange = d;
                NearestParty = position;
            }
        }

        public void Update(FleetFrame frame, Camera camera, int number)
        {
            var f = frame.data;
            float t = frame.Clock;
            PartyRange = 90 * 90;
            // Swing each yacht on its actual mooring. Distant boats keep their mast silhouettes.
            float range = frame.Preset == 2 ? 45 : frame.Preset == 1 ? 180 : 85;
            for (int i = 0; i < boats.Count; i++)
            {
                var boat = boats[i];
                float distance = (boat.position - frame.Eye).sqrMagnitude;
                if (boat.party != null && (distance < 130 * 130 || boat.party.gameObject.activeSelf))
                    Dance(boat.party, 1 / boat.size, boat.position, frame);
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
                var a = new Vector3(f[20],.26f,f[21]);
                var b = new Vector3(f[22],.26f,f[23]);
                stripe.SetPositionAndRotation(.5f*(a+b), Quaternion.LookRotation(b-a));
                stripe.localScale = new Vector3(.7f,1,(b-a).magnitude);
                stripePaint.SetFloat("_Line", f[19]);
            }
            for (int i = 0; i < traffic.Length; i++)
            {
                var craft = traffic[i];
                bool active = frame.Traffic == i + 1;
                if (craft.gameObject.activeSelf != active) craft.gameObject.SetActive(active);
                if (active && i < 2)
                {
                    if (frame.Party) Dance(guests[i], 1, new Vector3(f[25],0,f[26]), frame);
                    else if (guests[i].gameObject.activeSelf) guests[i].gameObject.SetActive(false);
                }
                if (active) craft.SetPositionAndRotation(new Vector3(f[25], .05f*Mathf.Sin(4*t), f[26]), Quaternion.Euler(i==2 ? -.3f : -2, f[27], 0));
            }
        }
    }
}
