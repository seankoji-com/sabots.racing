#if UNITY_STANDALONE_OSX && !UNITY_EDITOR
using System;
using System.IO;
using UnityEngine;
using Stopwatch = System.Diagnostics.Stopwatch;

namespace TomTom
{
    // Optional -tomtom-measure check for the windowed release app. It reads
    // only a course byte and a bounded stream of left/right inputs. Allocation
    // and disk I/O take place outside the interval between camera callbacks.
    internal sealed class MacTrial
    {
        const int Start = 300, End = 2100, MaxFrames = 9000;
        readonly byte[] keys;
        readonly string output;
        readonly double[] times = new double[MaxFrames];
        readonly int[] ticks = new int[MaxFrames];
        readonly float[] poses;
        readonly int boats;
        int count, width, height;
        bool done;
        public int Course => keys[0];

        public MacTrial(string directory)
        {
            if (!Path.IsPathRooted(directory)) throw new ArgumentException("Expected an absolute trial directory");
            var source = Path.Combine(directory,"helm.bin");
            if (new FileInfo(source).Length != End+16) throw new InvalidDataException("Bad control length");
            keys = File.ReadAllBytes(source);
            if (Course != 1 && Course != 2 || Array.Exists(keys,b=>b>3))
                throw new InvalidDataException("Bad control sequence");
            output = Path.Combine(directory,"pacing.bin");
            boats = Course == 1 ? 4 : 21;
            poses = new float[MaxFrames*boats*3];
        }

        public int Keys(int tick)
        {
            if (done) return 0;
            int mask = 0;
            for (int i = 0; i < 15; i++) mask |= keys[1+tick+i] << (2*i);
            return ~mask;
        }

        public void Drawn(FleetFrame frame)
        {
            double now = (double)Stopwatch.GetTimestamp()*1000/Stopwatch.Frequency;
            int tick = (int)frame.data[30];
            if (tick < Start || done) return;
            if (count == 0) { width = Screen.width; height = Screen.height; }
            if (frame.Boats != boats || frame.Preset != 0 || count == MaxFrames ||
                Screen.width != width || Screen.height != height || QualitySettings.antiAliasing != 4)
                throw new InvalidOperationException("Changed Mac trial workload");
            times[count] = now;
            ticks[count] = tick;
            for (int i = 0; i < boats; i++)
            {
                int k = FleetFrame.FirstBoat+i*FleetFrame.Stride;
                int j = (count*boats+i)*3;
                poses[j] = frame.data[k];
                poses[j+1] = frame.data[k+2];
                poses[j+2] = frame.data[k+3];
            }
            count++;
            if (tick < End) return;
            done = true;
            using (var writer = new BinaryWriter(File.Open(output,FileMode.CreateNew)))
            {
                writer.Write(width); writer.Write(height); writer.Write(boats); writer.Write(count);
                writer.Write(QualitySettings.vSyncCount); writer.Write(QualitySettings.antiAliasing);
                for (int i = 0; i < count; i++)
                {
                    writer.Write(times[i]); writer.Write(ticks[i]);
                    for (int j = 0; j < boats*3; j++) writer.Write(poses[i*boats*3+j]);
                }
            }
            Debug.Log("sabots.racing measured "+SystemInfo.graphicsDeviceType+" on "+SystemInfo.graphicsDeviceName);
            Application.Quit(0);
        }
    }
}
#endif
