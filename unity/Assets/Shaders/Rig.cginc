#ifndef TOM_RIG_INCLUDED
#define TOM_RIG_INCLUDED

// The visible rig and its sunlight pass must agree while tacking or luffing.
float4 _Belly;
float4 _Pose;

float4 trimSail(float4 p, out float3 normal)
{
    float h = saturate((p.y-.016)/3);
    float chord = 1.86 - 1.73*h + .09*sin(h*3.141593);
    float u = saturate((-p.z-.028)/chord);
    float shelf = 1-saturate(h/.07);
    float depth = _Belly.x*sqrt(saturate(sin(3.141593*(.2+.8*h))))*(1-shelf*shelf);
    float camber = 3.141593*pow(u,.72);
    float angle = _Belly.w*pow(h,1.3);
    float flog = _Belly.y*.087*sin(_Belly.z*18 + h*6 - 9*u)*u*saturate(h/.15);
    float puff = _Belly.z*2.15 + .13*unity_ObjectToWorld._m03 + .18*unity_ObjectToWorld._m23;
    float fold = depth*(1+.16*sin(puff-3.7*h)+.061*sin(1.73*puff-5.3*h));
    float x = chord*fold*sin(camber)+flog, along = chord*u;
    float sn,cs;
    sincos(angle,sn,cs);
    p.x = x*cs + along*sn;
    p.z = -.028 + x*sn-along*cs;
    float lean = fold*2.262*pow(max(.06,u),-.28)*cos(camber);
    normal = float3(cs-lean*sn,.06*fold*u,lean*cs+sn);
    return p;
}

float4 balanceBoat(float4 p, float3 hike, float3 duck)
{
    p.xyz += (hike-p.xyz)*_Pose.x + (duck-p.xyz)*_Pose.y;
    return p;
}
#endif
