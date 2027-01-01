using System.Runtime.InteropServices;
using UnityEngine;

namespace TomTom
{
    // One bounded, contiguous message per Update. The paired writer is Web/packet.ts.
    // World positions are in metres, x east and z north. All angles here are degrees.
    internal sealed class FleetFrame
    {
        public const int Version = 13;
        public const int MaxBoats = 22, MaxMarks = 16;
        public const int FirstBoat = 64, Stride = 26;
        public const int FirstMark = FirstBoat + MaxBoats * Stride;
        public const int Burst = FirstMark + MaxMarks * 4, WindCount = Burst + 3, MaxArrows = 120;
        public const int Gusts = WindCount + 1 + MaxArrows * 6, Grid = 64;
        public const int Fish = Gusts + 2 + Grid * Grid;
        public const int Sunlight = Fish + 10, Bow = Sunlight + 8, Hits = Bow + 4, MaxHits = 10;
        public const int Flock = Hits + 1 + MaxHits * 6, Birds = 6, Ribs = 29, Bird = 8 + Ribs * 4;
        public const int Jellies = Flock + 1 + Birds * Bird, MaxJellies = 16;
        public const int Quads = Jellies + 1 + MaxJellies * 12, Lanes = 2, Crew = 4, Joints = 14;
        public const int Quad = 8 + Crew * Joints * 12;
        public readonly float[] data = new float[Visitor + 7];
        public const int Visitor = Quads + Lanes * Quad;
        public float Clock => data[1];
        public int Preset => (int)data[3];
        public Vector3 Eye => Position(4);
        public Quaternion Look => new Quaternion(data[7], data[8], data[9], data[10]);
        public float Fov => data[11];
        public float Wind => data[12];
        public float Speed => data[13];
        public int Boats => (int)data[14];
        public int Marks => (int)data[15];
        public int Traffic => (int)data[24] & 3;
        public bool Party => ((int)data[24] & 4) != 0;
        public bool Reset => data[29] > 0;
        public bool Preview => data[31] > 0;
        public Vector3 Sun => Position(Sunlight);
        public Vector4 BowWave => new Vector4(data[Bow], data[Bow + 1], data[Bow + 2], data[Bow + 3]);
        public bool Still => data[Sunlight + 7] > 0;
        public Vector4 Shutter => new Vector4(data[Sunlight + 3], data[Sunlight + 4], 0, 0);
        public Vector4 Ahead => new Vector4(data[Sunlight + 5], data[Sunlight + 6], 0, 0);
        public Quaternion Rotation(int i) => new Quaternion(data[i], data[i + 1], data[i + 2], data[i + 3]);
        public Vector3 Position(int i) => new Vector3(data[i], data[i + 1], data[i + 2]);

#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] static extern int TomTomUpdate([In, Out] float[] values, int length);
        [DllImport("__Internal")] static extern void TomTomDrawn(int tick, int boats, int width, int height, int samples, int reflections);
#endif
        public bool Read()
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            var version = TomTomUpdate(data, data.Length);
            if (version == 0) return false;
            if (version != Version || data[0] != Version || Boats < 1 || Boats > MaxBoats || Marks < 0 || Marks > MaxMarks)
                throw new System.InvalidOperationException("Mismatched sabots.racing Web player and race host");
            return true;
#else
            return false;
#endif
        }

        public void Drawn(int reflections)
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            TomTomDrawn((int)data[30], Boats, Screen.width, Screen.height, QualitySettings.antiAliasing, reflections);
#endif
        }
    }
}
