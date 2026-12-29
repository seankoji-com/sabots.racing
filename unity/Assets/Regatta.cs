using System;
using UnityEngine;

namespace TomTom
{
    [Serializable]
    public sealed class Part
    {
        public string name, kind;
        public int paint;
        public float gloss;
        public Mesh mesh, distant;
        public Matrix4x4[] moorings;
    }

    [Serializable]
    public sealed class Livery
    {
        public string name, colour, cockpit;
        public int hull, sail, ink, helm, crew;
    }

    public sealed class Regatta : ScriptableObject
    {
        public int version;
        public Part[] parts;
        public Texture2D[] maps;
        public Livery[] fleet;
        public Texture2D ripples, foam, shade, clouds;
        /// <summary>For each quad, its shirt and then each rower's skin and hair. Hair is stored at half strength.</summary>
        public string[] dyes;
        public Material mooring;

        public Part Find(string name)
        {
            foreach (var part in parts) if (part.name == name) return part;
            throw new ArgumentException("No regatta part named " + name);
        }

        public Texture2D Map(int id) => id < 0 ? Texture2D.whiteTexture : maps[id];
    }
}
