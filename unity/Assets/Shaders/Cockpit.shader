Shader "TomTom/Cockpit"
{
    SubShader
    {
        Tags { "Queue"="Geometry+10" }
        Pass
        {
            ZWrite Off
            Cull Off
            ColorMask 0
            Stencil { Ref 1 WriteMask 1 Comp Always Pass Replace }
        }
    }
}
