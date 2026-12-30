// What the sailor is made of, on high quality: the painted atlas gives the colours, and this adds what tells skin
// from cloth from foam. Everything is worked out from where a point sits on the body in the bind pose (metres, as
// art/sailor/atlas.py paints it), so a crease stays on its elbow however the arm is bent.
import { Color, type MeshStandardMaterial, type Texture } from "three";
import { detailTexture } from "./detail-texture";

/** Where cloth bunches: waist, armpits, elbows, lap and above the knees. */
const BUNCHING = /* glsl */ `
  float blob(vec3 p, vec3 at, float r) {
    vec3 d = p - at;
    d.x = abs(p.x) - at.x;
    return exp(-dot(d, d) / (r * r));
  }
  float bunching(vec3 p) {
    return clamp(blob(p, vec3(0.0, 0.80, p.z), 0.055) + blob(p, vec3(0.15, 1.02, 0.0), 0.075)
      + blob(p, vec3(0.275, 0.949, 0.016), 0.07) + blob(p, vec3(0.08, 0.72, 0.02), 0.085)
      + blob(p, vec3(0.11, 0.50, 0.03), 0.07), 0.0, 1.0);
  }
`;

/** Lumps in the cut of the clothes, for the few thousand vertices. */
const LUMPS = /* glsl */ `
  float kitHash(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.11, 0.37, 0.71));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float kitNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(kitHash(i), kitHash(i + vec3(1, 0, 0)), f.x),
                   mix(kitHash(i + vec3(0, 1, 0)), kitHash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(kitHash(i + vec3(0, 0, 1)), kitHash(i + vec3(1, 0, 1)), f.x),
                   mix(kitHash(i + vec3(0, 1, 1)), kitHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
`;

// The life jacket follows art/sailor/layout.py's vest_mask. The binding
// sits a little inboard of the shoulder, where the decimated armhole would
// pull the edging into a zigzag. Metres in the bind pose, positive inside.
const VEST = /* glsl */ `
  float vestEdge(vec3 p, float front) {
    float ax = abs(p.x);
    float neck = 0.05 * mix(smoothstep(1.061, 1.106, p.y), smoothstep(1.006, 1.111, p.y), front);
    float arm = max(1.016 - p.y, .102 - ax);
    return min(min(p.y - 0.798, arm), neck > 0.004 ? ax - neck : 1.0);
  }
`;

const FRAGMENT_PARS = /* glsl */ `
  uniform mat4 modelViewMatrix;
  uniform sampler2D kitIds;
  uniform sampler2D kitDetail;
  uniform vec3 kitJacket;
  uniform vec3 kitSleeves;
  varying vec3 vBind;
  varying vec3 vBindNormal;
  ${BUNCHING}
  ${VEST}
  float kitShare(vec4 ids, vec4 share, float want) { return dot(share, 1.0 - step(2.5, abs(ids - want))); }
  // Compute the footprint before the glove branch. A glove edge can
  // cross a 2x2 pixel group, where derivatives inside the branch vary
  // even between draws of the same pose.
  float gripSeam(float d, float half_, float footprint) {
    return 1. - smoothstep(half_, half_ + .38 * footprint, abs(d));
  }
  float seamLine(float d, float half_) {
    float px = max(fwidth(d), 1e-5);
    return 1.0 - smoothstep(half_, half_ + px, abs(d));
  }
`;

/** Detail shared by the player's helm and crew, in the hand frame of grip.ts. */
const GLOVES = /* glsl */ `
    float glove = 0.;
    #ifdef FITTED_SHADES
    if (ax > .306) {
      // The grip darkens the palm and the inside of the fingers.
      vec3 hand = vec3(ax, p.yz) - vec3(.3747, .8522, .15558);
      float lengthwise = dot(hand, vec3(.4555, -.52227, .72094));
      float widthwise = dot(hand, vec3(-.47287, .54419, .693));
      float inward = dot(hand, vec3(-.75426, -.65657, .000916));
      float palm = step(-.017, lengthwise);
      float radius = length(vec2(lengthwise - .0733, inward - .024));
      float inside = 1. - smoothstep(.012, .026, radius);
      float between = abs(fract((widthwise + .003) / .0168) - .5);
      float crease = smoothstep(.24, .5, between) * (1. - smoothstep(.022, .034, abs(widthwise)));
      float gripShade = min(.68, .60 * inside + .55 * crease * smoothstep(.04, .082, lengthwise));
      c *= 1. - palm * gripShade;
      // Small areas of exposed cuticle and the crease of the second joint.
      float gx = lengthwise, gy = widthwise, gz = inward;
      float angle_ = atan(.0733 - gx, gz - .024);
      float finger = floor((gy + .036) / .0168);
      float tip = mix(-.055, .36, step(1.5, finger) - step(2.5, finger)) - .61 * (1. - step(.5, finger));
      vec2 nail = vec2(gy - (.0168 * finger - .028), .022 * (angle_ - tip)) / vec2(.0045, .0056);
      float nailBed = palm * (1. - smoothstep(.60, 1.2, length(nail))) * smoothstep(.017, .022, radius);
      c = mix(c, vec3(.67,.332,.253) * (1. + .21 * smoothstep(.28, .9, nail.y)), .67 * nailBed * near);
      c *= 1. - .14 * palm * near * gripSeam(.021 * (angle_ - tip + .62), .00034, fine);
      // Short-finger gloves. The back is breathable mesh with a reinforced
      // knuckle panel and a bound edge. The wrist closes with a rubber tab.
      float cut = gz - .023 - .016 * (1. - smoothstep(.058, .08, gx));
      glove = palm * smoothstep(-.016, -.013, gx) * (1. - smoothstep(-.0004, .0004 + fine * .33, cut));
      glove *= 1. - smoothstep(6., 8.5, vViewPosition.z);
      float edge_ = gripSeam(cut + .002, .00146, fine);
      float band_ = gx - .010 - .12 * gy;
      float strap = 1. - smoothstep(-.0003, .0003 + fine * .25, band_);
      float top_ = gx - .082 + .18 * gy + 12. * gy * gy;
      float panel_ = max(abs(gy - .002 + .31 * gx) - .014 - .26 * gx, max(-band_, top_));
      float back = 1. - smoothstep(.001, .011, gz);
      float inset_ = (1. - smoothstep(-.0005, .0005 + fine * .24, panel_)) * back;
      float sew = gripSeam(panel_ + .0021, .00021, fine) * step(.32, fract(297. * (gx + gy))) * back * near;
      float mesh = cos(3520. * (gx + gy * .3)) * cos(2940. * gy) * near;
      vec3 gloveColour = mix(vec3(.081, .077, .075), vec3(.014, .021, .029), back);
      gloveColour = mix(gloveColour, vec3(.032,.052,.089) * (1. + .28 * mesh), inset_);
      gloveColour += .076 * sew;
      float sash = gripSeam(gy - .027 + .92 * gx - 6.2 * gx * gx, .0037, fine) * inset_;
      gloveColour = mix(gloveColour, vec3(.068,.115,.17), sash);
      gloveColour = mix(gloveColour, vec3(.008, .010, .015), max(edge_, strap));
      float trim_ = gripSeam(band_ - .002, .0012, fine);
      gloveColour = mix(gloveColour, vec3(.072, .247, .47), .90 * trim_);
      vec2 emblem = vec2(-gy - .003, band_ + .014);
      float tab = length(max(abs(emblem) - vec2(.010,.005), vec2(0.))) - .003;
      gloveColour = mix(gloveColour, vec3(.05, .065, .08), back * (1. - smoothstep(-.0006, .0006 + fine * .4, tab)));
      float pennant = max(abs(emblem.y - .001) - .0046, max(abs(emblem.x) + .76 * emblem.y - .0049, .0006 - abs(emblem.x)));
      float flag = back * (1. - smoothstep(-.0003, .0003 + fine * .3, pennant));
      gloveColour = mix(gloveColour, vec3(.82, .38, .047), flag);
      gloveColour *= 1. + .26 * near * grain + .14 * mottle - gripShade;
      c = mix(c, gloveColour, glove);
      kitHeight += glove * (.0006 * (1. + edge_ + strap + trim_ + .8 * sew) + .00026 * grain * near);
    }
    #endif
`;

// Run straight after the atlas is read: sorts the texel into skin, hair, cloth, foam, webbing or neoprene, then
// gives each its colour detail, height, gloss and the soft shadow where one part of the body shades another.
const DETAIL = /* glsl */ `
  #include <map_fragment>
  float kitHeight = 0.0;
  float kitRough = 0.82;
  float kitSkin = 0.0;
  float kitSheen = 0.0;
  // Switch the texture and bump derivatives for the whole sailor. Cutting
  // through a sleeve at a per-pixel depth made adjacent pixels flicker.
  float detailWeight = 1.0 - smoothstep(7.0, 8.5, -modelViewMatrix[3].z);
  vec3 distantKit = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), 0.14) * 0.93;
  if (detailWeight > 0.0) {
    vec2 size = vec2(textureSize(kitIds, 0));
    vec2 texel = clamp(vMapUv, 0.0, 0.999) * size - 0.5;
    vec2 f = fract(texel);
    ivec2 base = ivec2(floor(texel));
    vec4 ids = 255.0 * vec4(texelFetch(kitIds, base, 0).a, texelFetch(kitIds, base + ivec2(1, 0), 0).a,
      texelFetch(kitIds, base + ivec2(0, 1), 0).a, texelFetch(kitIds, base + ivec2(1, 1), 0).a);
    vec4 share = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
    vec3 p = vBind;
    float ax = abs(p.x);
    float front = smoothstep(-.15, .15, vBindNormal.z);
    float jacket = kitShare(ids, share, 249.0), straps = kitShare(ids, share, 243.0), cap = kitShare(ids, share, 237.0);
    float sleeves = kitShare(ids, share, 231.0), cuffs = kitShare(ids, share, 225.0), shorts = kitShare(ids, share, 219.0);
    float fine = max(fwidth(p.x) + fwidth(p.y) + fwidth(p.z), 1e-5);
    // The vest's own outline over the trunk, in the kit's colours, bound all round its edge in dark tape. The atlas
    // paints a binding there too, in saw-teeth of whole texels that its height would light up as specks: not used.
    float inset = vestEdge(p, front);
    float atEdge = straps * step(abs(inset), mix(.012, .033, smoothstep(.974, .997, p.y)));
    straps -= atEdge;
    float worn = jacket + sleeves + atEdge;
    float trunk = step(ax, 0.14) * step(0.775, p.y) * step(p.y, 1.19) * step(0.5, worn);
    float within = smoothstep(-0.0015 - 0.4 * fine, 0.0015 + 0.4 * fine, inset);
    jacket = mix(jacket, worn * within, trunk);
    sleeves = mix(sleeves, worn * (1.0 - within), trunk);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(kitSleeves, kitJacket, within), trunk);
    float hem = step(ax, 0.15) * step(0.775, p.y) * step(p.y, 1.19) * step(0.5, jacket + sleeves + straps)
      * (1.0 - smoothstep(0.0036, 0.0053 + fine * 0.7, abs(inset)));
    float cloth = max(max(sleeves, cuffs), shorts);
    float plain = 1.0 - clamp(cloth + jacket + straps + cap, 0.0, 1.0);
    float boot = plain * (1.0 - step(0.114, p.y));
    float eye = step(812.0 / 1024.0, vMapUv.x) * (1.0 - step(908.0 / 1024.0, vMapUv.x)) * step(72.0 / 1024.0, vMapUv.y)
      * (1.0 - step(168.0 / 1024.0, vMapUv.y));
    float bright = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
    float hair = plain * step(1.2, p.y) * (1.0 - smoothstep(0.02, 0.08, bright)) * (1.0 - eye);
    // Follow the cap from the nape to the ears, lifting off the ear
    // itself. The cut varies with the grain of the hair at the temples.
    float sideHead = max(smoothstep(.046, .061, ax), 1. - smoothstep(-.008, .025, p.z));
    float repaint = sideHead * smoothstep(1.204, 1.233, p.y) * (1. - smoothstep(.096, .107, p.z)) * plain;
    float earTop = smoothstep(.002, .041, p.z) * (1. - smoothstep(.054, .084, p.z));
    float wisps = p.z + mix(-.46, .21, smoothstep(.008, .077, p.z)) * (p.y - 1.297) + .15 * ax;
    float lock = mix(p.x - .18 * p.y, wisps, smoothstep(-.021, .021, p.z));
    vec2 comb = texture2D(kitDetail, vec2(12. * lock + .03 * sin(p.y * 141.), 1.92 * p.y)).ra;
    float ends = (.008 * (comb.x - .48) + .006 * (comb.y - .53)) * mix(.71, 1.12, smoothstep(.001,.07,p.z));
    float nape = 1.250 + .003 * smoothstep(.020, .063, ax) + .0007 * sin(p.x * 142.);
    float line = mix(nape, 1.289, smoothstep(.016, .048, p.z));
    line = mix(line, 1.315, earTop);
    line += .005 * smoothstep(.076, .086, ax) * earTop + ends;
    float templeHair = .083 + .44 * (p.y - 1.289) - .56 * ends;
    float haircut = min(p.y - line, templeHair - p.z);
    float fringe = smoothstep(-.0016, .0029, haircut);
    vec3 dark = vec3(.026, .015, .010) * (.40 + .81 * comb.x + .43 * comb.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.553,.275,.153), dark, fringe), repaint);
    hair = mix(hair, fringe, repaint);
    float skin = plain * (1.0 - boot) * (1.0 - hair) * (1.0 - eye);
    float near = 1.0 - smoothstep(0.0016, 0.0045, fine);
    // One baked sample apiece: grain over a hand's width, blotches and creases over half a metre.
    vec2 across = vec2(p.x + p.z, p.y);
    vec4 finely = texture2D(kitDetail, across * 6.6);
    vec4 broadly = texture2D(kitDetail, across * 2.4);
    float grain = finely.r - 0.5;
    float mottle = broadly.g - 0.5;
    vec3 c = diffuseColor.rgb;

    // Dyed cloth in open air is never as pure as a screen colour: greyed a little, faded unevenly by the salt.
    float dyed = clamp(cloth + jacket + cap, 0.0, 1.0);
    c = mix(c, vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), 0.14 * dyed) * (1.0 + dyed * (0.2 * mottle + 0.08 * (broadly.a - 0.5)));

    // Woven and knitted cloth: threads, and the creases it falls into. The threads are colour only: taken as
    // height, their slope beats against the pixels and rings the cloth with contours.
    float fold = texture2D(kitDetail, vec2(across.x, p.y * 2.9 + 0.05 * mottle)).g;
    float bunch = bunching(p);
    // Broad pulls run slantwise from where it bunches, as a wet rash top's do.
    float pull = texture2D(kitDetail, vec2(across.x * 1.7 + 0.8 * p.y, p.y * 0.9 - 0.5 * across.x) + 0.05 * mottle).a;
    float bend = sin((ax - p.y + .57 * p.z) * 165. + 4. * pull);
    kitHeight += cloth * ((fold - .5) * (.0013 + .0021 * bunch)
      + (pull - .5) * (.0010 + .0012 * bunch) + .00075 * bunch * bend);
    float hollowed = (1.0 - fold) * (0.10 + 0.21 * bunch) + (1.0 - pull) * 0.12;
    c *= 1.0 - cloth * (hollowed - 0.14 * fold * bunch) + cloth * 0.16 * grain;
    // A flat seam down each side and along the inside of the leg.
    float seam = cloth * seamLine(p.z - 0.012, 0.0011) * (1.0 - smoothstep(.105, .14, ax));
    c *= 1.0 - 0.3 * seam;
    kitHeight -= 0.0008 * seam;

    // The buoyancy vest: fat foam panels in nylon, pinched at their seams and stitched either side of them.
    float frontSeam = min(abs(p.y - 0.894), min(abs(p.y - 1.012), mix(abs(p.x), abs(ax - 0.058), front)));
    float edge = min(min(frontSeam, abs(p.y - 0.80)), max(inset, 0.0));
    float puff = sqrt(clamp(edge / 0.022, 0.0, 1.0));
    float ripstop = max(seamLine(mod(p.x + p.z, 0.008) - 0.004, 0.0004), seamLine(mod(p.y, 0.008) - 0.004, 0.0004)) * near;
    kitHeight += jacket * (0.0065 * puff + 0.0011 * texture2D(kitDetail, across * vec2(0.7, 2.3)).g * (1.0 - puff * 0.5));
    c *= 1.0 - jacket * (0.34 * (1.0 - smoothstep(0.0, 0.012, edge)) - 0.06 * ripstop);
    float stitch = seamLine(edge - 0.0062, 0.0007) * (.48 + .44 * sin((p.x + p.y + p.z) * 1070.) * near) * (1. - smoothstep(.0013, .0036, fine));
    c = mix(c, vec3(0.34, 0.31, 0.27), jacket * stitch * .41);
    // A band of reflective tape across each shoulder of the vest.
    float tape = jacket * seamLine(p.y - 1.052, 0.0075) * smoothstep(.041, .043, ax) * (1. - smoothstep(.094, .096, ax));
    c = mix(c, vec3(0.42, 0.45, 0.47) * (1. + .085 * near * sin(p.x * 1628.)), tape);
    // Webbing: ribbed tape, with a moulded buckle on each strap.
    float rib = sin(p.y * 1500.0) * (1.0 - smoothstep(0.0006, 0.0015, fine));
    kitHeight += straps * (0.0055 + 0.00018 * rib);
    c *= 1.0 + straps * 0.2 * rib;
    float strapAt = min(abs(p.y - 0.833), abs(p.y - 0.955));
    vec2 b = vec2(p.x - 0.03, strapAt);
    float buckle = front * step(0.79, p.y) * step(p.y, 1.0) * (1.0 - smoothstep(0.0, fine, max(abs(b.x) - 0.019, b.y - 0.012)));
    float catch_ = buckle * (1.0 - smoothstep(0.0, fine, max(abs(b.x) - 0.008, b.y - 0.006)));
    c = mix(c, mix(vec3(0.035, 0.037, 0.042), vec3(0.012), catch_), buckle);
    kitHeight += buckle * (0.004 - 0.0015 * catch_);

    c = mix(c, vec3(0.012, 0.013, 0.017), hem);
    kitHeight += hem * .00048;

    // Cap: stitching beside each seam of its six panels.
    float around = atan(p.x, p.z - 0.05);
    float panel = abs(fract(around * 0.9549 + 0.5) - 0.5) / 0.9549;
    float capSeam = cap * seamLine(panel * length(vec2(p.x, p.z - 0.05)) - 0.0042, 0.0006) * step(0.4, fract(p.y * 170.0)) * near;
    c = mix(c, c * 1.9 + 0.03, 0.5 * capSeam);
    kitHeight += cap * (0.00035 * grain * near);
    // Embroidered sail and hull, about four centimetres across on the front panels.
    #ifdef FITTED_SHADES
    vec2 logo = vec2(p.x, p.y - 1.365) * 1.20;
    float frontPanel = cap * smoothstep(.1, .13, p.z) * (1. - smoothstep(.17, .18, p.z))
      * (1. - smoothstep(.004, .012, fine));
    float y = logo.y;
    float jib = max(max(-.020 - logo.x + .58 * y, logo.x + .001), max(-y, y - .029));
    float mainSail = max(max(.0018 - logo.x, logo.x + .72 * y - .019), max(-y, y - .023));
    float boat = max(ax - .022 - .52 * (y + .003), abs(y + .005) - .0024);
    float white = frontPanel * (1. - smoothstep(0., fine * .68, min(mainSail, boat)));
    float gold = frontPanel * (1. - smoothstep(0., fine * .68, jib));
    c = mix(c, vec3(.77, .81, .8), white);
    c = mix(c, vec3(.98, .49, .06), gold);
    kitHeight += .0009 * (white + gold) * (1. + .24 * grain);
    #endif

    // Neoprene boots, with a taped seam and a wet edge to the sole.
    kitHeight += boot * (0.0004 * grain * near + 0.0014 * fold);
    c = mix(c, c * 2.6 + 0.01, boot * seamLine(p.y - 0.078, 0.0022));
    c *= 1.0 + boot * 0.45 * grain * near;

    // Skin: warmer and a little uneven, redder at the cheeks, nose, knees, elbows and knuckles.
    float face = skin * smoothstep(1.195, 1.225, p.y) * smoothstep(-0.2, 0.25, vBindNormal.z);
    float flush = face * (blob(p, vec3(0.043, 1.278, 0.125), 0.02) + 0.7 * blob(p, vec3(0.0, 1.283, 0.152), 0.012))
      + skin * (blob(p, vec3(0.118, 0.415, 0.09), 0.04) + blob(p, vec3(0.28, 0.945, -0.01), 0.035) + 0.6 * blob(p, vec3(0.40, 0.81, 0.2), 0.05));
    c *= mix(vec3(1.0), vec3(0.91, 0.80, 0.73) * (1.0 + 0.105 * mottle + 0.085 * grain * near), skin);
    c *= mix(vec3(1.0), vec3(1.105, 0.715, 0.68), clamp(flush, 0.0, 1.0) * 0.7);
    // A few soft freckles, scattered independently over the cheeks.
    vec2 cheek = vec2(p.x * (1. + 98. * p.x * p.x), p.y + .23 * p.x) * 164.;
    vec3 luck = textureLod(kitDetail, floor(cheek) * .2371, 0.).rgb;
    vec2 spot = fract(cheek) - .5 + (luck.gb - .5) * .87;
    float scatter = 1. - smoothstep(.012, .046, dot(spot, spot));
    float freckle = scatter * smoothstep(.46, .75, luck.r) * blob(p, vec3(.031, 1.279, .14), .026);
    c *= 1. - vec3(.24, .38, .41) * freckle * face * near;
    // Hair in strands, kept low: a bright strand on black hair reads as grey.
    vec2 strand = texture2D(kitDetail, vec2(around * 1.4, p.y * 2.0)).ra;
    c *= 1.0 + hair * 0.5 * (strand.x - 0.55);
    kitHeight += hair * 0.0012 * strand.y;

    // Where the body shades itself: under the vest and the chin, in the armpits, inside the arms, between the
    // legs, under the peak of the cap and under the thighs that are sat on.
    float shade = 0.0;
    shade += 0.36 * (1.0 - jacket) * (1.0 - straps) * (1.0 - smoothstep(0.0, 0.055, 0.80 - p.y)) * step(p.y, 0.805) * (1.0 - step(0.17, ax));
    shade += 0.34 * blob(p, vec3(0.135, 1.0, 0.01), 0.055);
    shade += 0.2 * step(0.175, ax) * step(0.82, p.y) * smoothstep(0.1, 0.8, -vBindNormal.x * sign(p.x));
    shade += 0.3 * blob(p, vec3(0.0, 0.67, 0.0), 0.075);
    shade += 0.18 * (1.0 - step(0.76, p.y)) * step(0.3, p.y) * smoothstep(0.2, 0.9, -vBindNormal.z);
    shade += 0.32 * smoothstep(1.13, 1.18, p.y) * (1.0 - smoothstep(1.215, 1.25, p.y)) * smoothstep(0.05, 0.6, -vBindNormal.y) * smoothstep(-0.35, 0.35, vBindNormal.z);
    // Under the peak of the cap, which shades the forehead and the tops of the eyes.
    shade += 0.42 * (face + eye) * smoothstep(1.296, 1.34, p.y);
    // The face's own shape, as soft light from above would pick it out: eyes set back under the brow, the sides of
    // the nose and under its tip, under the lower lip, the hollow below each cheekbone and along the jaw.
    float eyes = blob(p, vec3(0.031, 1.309, 0.14), 0.017);
    float beside = (ax - 0.014) / 0.0065, brow = (p.y - 1.3225) / 0.0042;
    float nose = face * exp(-beside * beside) * smoothstep(1.262, 1.275, p.y) * (1.0 - smoothstep(1.296, 1.312, p.y));
    float beneath = face * (blob(p, vec3(0.0, 1.262, 0.156), 0.009) + 0.7 * blob(p, vec3(0.0, 1.238, 0.152), 0.009));
    float hollow = face * blob(p, vec3(0.052, 1.244, 0.12), 0.022);
    float jaw = skin * smoothstep(1.15, 1.2, p.y) * (1.0 - smoothstep(1.208, 1.24, p.y));
    shade += 0.2 * eyes * (face + eye) + 0.2 * nose + 0.24 * beneath + 0.16 * hollow + 0.2 * jaw;
    // And where it catches the light: the bridge of the nose, the cheekbones and the chin.
    float lit = face * (blob(p, vec3(0.0, 1.287, 0.158), 0.008) + blob(p, vec3(0.046, 1.283, 0.132), 0.015)
      + 0.6 * blob(p, vec3(0.0, 1.222, 0.15), 0.01));
    c *= 1.0 + 0.18 * clamp(lit, 0.0, 1.0);
    // Brows drawn a little firmer than the atlas's texels keep them; eyes and lips held back, or the face stares
    // like a doll's at the few dozen pixels it gets.
    c *= 1.0 - 0.24 * face * exp(-brow * brow) * smoothstep(0.008, 0.018, ax) * (1.0 - smoothstep(0.044, 0.055, ax));
    c *= 1.0 - 0.3 * eye;
    float close = 1. - smoothstep(.003, .013, fine);
    // The lip line sits just inside the upper lip and lifts at the corners.
    float up = smoothstep(.005, .024, ax);
    float part = p.y - 1.23896 - .00159 * up;
    float mouth = smoothstep(.136, .144, p.z) * (1. - smoothstep(.016, .024, ax));
    float lips = mouth * (1. - smoothstep(.0023, .008 - .005 * up, abs(part - .0004)));
    float lipEdge = mouth * (1. - smoothstep(.00008, .00141 + .0003 * up, abs(part))) * close;
    float press = mouth * (1. - smoothstep(.00072, .0020, abs(part + .00034))) * close;
    c *= 1. - vec3(.019, .17, .123) * lips;
    c *= 1. - vec3(.28, .38, .34) * lipEdge;
    shade += press * .18;
    float innerLip = smoothstep(.084, .111, p.z) * (1. - smoothstep(.137, .146, p.z))
      * (1. - smoothstep(.01, .017, ax)) * (1. - smoothstep(.008, .020, abs(p.y - 1.238)));
    c *= 1. - vec3(.885,.958,.943) * innerLip;
    kitHeight += .00028 * lips;
    // Recesses under the nose and at either corner of the mouth.
    vec2 naris = vec2(ax - .0078, p.y - 1.265 - .18 * (ax - .0078)) / vec2(.0031, .00144);
    float nostril = exp(-dot(naris, naris)) * smoothstep(.148, .154, p.z);
    shade += close * (.43 * nostril + .24 * blob(p, vec3(.022, 1.24, .145), .0044));
    // Warm concha inside the rolled rim of the ear.
    float ear = smoothstep(.062, .074, ax) * skin * smoothstep(1.233, 1.264, p.y) * (1. - smoothstep(.066, .077, p.z));
    vec2 pinna = vec2(p.z - .049 - (p.y - 1.285) * .13, p.y - 1.285) / vec2(.014,.021);
    float bowl = (1. - smoothstep(.24, .8, length(pinna - vec2(-.03,-.075)))) * ear;
    float helix = ear * (1. - smoothstep(.06,.25,abs(length(pinna) - .78)));
    float foldEar = ear * (1. - smoothstep(.04,.19,abs(length(pinna - vec2(.28,-.19)) - .54)));
    float inner = ear * (1. - smoothstep(.13,.4,length(pinna - vec2(.21,-.133))));
    shade += ear * .063 + bowl * .187 - .17 * helix - .125 * foldEar;
    c *= 1. - vec3(.17,.23,.28) * bowl - vec3(.17,.18,.15) * inner;
    c *= 1. - ear * vec3(.005,.17,.16);
    kitHeight += .00088 * (helix + .8 * foldEar - bowl);
    // Shade from the shield, including its cups over the inner eye.
    shade += .37 * face * smoothstep(1.263,1.29,p.y) * smoothstep(.071,.123,p.z);
    shade += .24 * skin * blob(p, vec3(.072,1.309,.088),.017);
    #ifdef FITTED_SHADES
    shade += close * face * .39 * blob(p, vec3(.009,1.293,.145),.008);
    #endif
    c = mix(c,vec3(.21,.084,.05),eye * (1. - smoothstep(.018,.03,ax)));
    shade += 0.1 * jacket * (1.0 - smoothstep(0.80, 0.86, p.y));
    c *= 1.0 - min(shade, 0.61);
    // The player's pair has its own geometry. The other boats get a
    // single painted shield with the same tall nose notch and blue arms.
    #ifndef FITTED_SHADES
    float temple = smoothstep(.044, .07, ax);
    float bridge = 1. - smoothstep(.002, .017, ax);
    float bottom = 1.28 + .024 * bridge + .012 * temple;
    float pane = smoothstep(bottom, bottom + .0016, p.y) * (1. - smoothstep(1.318, 1.323, p.y + .005 * temple));
    pane *= smoothstep(.087, .116, p.z);
    float band = smoothstep(.056, .069, ax) * smoothstep(.014, .032, p.z)
      * (1. - smoothstep(.002, .004, abs(p.y - (1.295 + .17 * p.z))));
    float glasses = max(pane, band) * (1. - cap);
    vec3 mirror = mix(vec3(.021, .245, .201), vec3(.103, .071, .27), smoothstep(.021, .058, ax));
    mirror *= .54 + .46 * smoothstep(1.293, 1.309, p.y);
    c = mix(c, mix(mirror, vec3(.015, .105, .24), band), glasses);
    #else
    float glasses = 0.;
    #endif
    ${GLOVES}
    diffuseColor.rgb = mix(distantKit, c, detailWeight);

    kitSkin = skin * (1. - .63 * press) * (1. - innerLip);
    kitSheen = 0.55 * cloth + 0.3 * jacket + 0.35 * cap;
    kitRough = 0.97 * cloth + 0.72 * jacket + 0.80 * straps + 0.92 * cap + 0.70 * boot + (0.66 + 0.10 * mottle) * skin + 0.8 * hair + 0.2 * eye;
    kitRough = mix(mix(kitRough, 0.9, hem), 0.32, max(buckle, tape));
    kitRough = mix(clamp(kitRough, 0.2, 0.95), 0.12, glasses);
    kitSkin *= (1. - glasses) * (1. - glove);
    kitSheen += .31 * glove;
    kitRough = mix(.82, mix(kitRough, .86, glove), detailWeight);
    kitSkin *= detailWeight;
    kitSheen *= detailWeight;
  } else diffuseColor.rgb = distantKit;
`;

const BUMP = /* glsl */ `
  #include <normal_fragment_maps>
  if (detailWeight > 0.0) {
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
    vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
    float det = dot(sx, r1);
    vec3 slope = sign(det) * (dFdx(kitHeight) * r1 + dFdy(kitHeight) * r2) / max(abs(det), 1e-10);
    // The seams are rounded tape. A whole change of panel across one
    // pixel mustn't turn the normal edge-on and flash in the low sun.
    normal = normalize(normal - detailWeight * slope * inversesqrt(1. + 6.25 * dot(slope, slope)));
  }
`;

// Light on skin carries round past the edge of its shadow and comes out red, as it does through a child's cheek.
// Cloth catches a soft rim of sky at a glancing angle.
const LIGHT = /* glsl */ `
  #include <lights_fragment_end>
  #if NUM_DIR_LIGHTS > 0
  {
    float facing = dot(normal, directionalLights[0].direction);
    // The rough fabric scatters a glancing highlight. Suppress the
    // pinpoints where view and sun both skim the same fold.
    float graze = min(facing, dot(normal, geometryViewDir));
    reflectedLight.directSpecular *= mix(1., smoothstep(.0, .23, graze), smoothstep(.27, .61, kitRough));
    float wrap = saturate((facing + 0.55) / 1.55) - saturate(facing);
    reflectedLight.directDiffuse += kitSkin * wrap * vec3(0.95, 0.34, 0.2) * directionalLights[0].color * BRDF_Lambert(material.diffuseColor);
  }
  #endif
  {
    float rim = pow(1.0 - saturate(dot(normal, geometryViewDir)), 3.0);
    reflectedLight.indirectDiffuse *= 1.0 + kitSheen * rim * 1.3;
    reflectedLight.indirectDiffuse += kitSkin * rim * 0.019 * vec3(1.0, 0.75, 0.6);
  }
`;

/**
 * Dresses a sailor's material in cloth, foam and skin. `ids` is the model's own atlas, whose alpha channel names
 * the kit region of each texel (art/sailor/layout.py KIT_IDS), which a repainted kit no longer carries. `jacket`
 * and `sleeves` are the kit's sRGB colours, for the life jacket's edge.
 */
export function dressSailor(material: MeshStandardMaterial, ids: Texture, jacket: number, sleeves: number, fitted = false) {
  if (fitted) material.defines = { ...material.defines, FITTED_SHADES: 1 };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.kitIds = { value: ids };
    shader.uniforms.kitDetail = { value: detailTexture() };
    shader.uniforms.kitJacket = { value: new Color(jacket) };
    shader.uniforms.kitSleeves = { value: new Color(sleeves) };
    shader.vertexShader = "varying vec3 vBind;\nvarying vec3 vBindNormal;\n" + LUMPS + BUNCHING + shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      vBind = position;
      vBindNormal = normal;
      // A slight smile. Raise the corners of the mouth and the cheek above each
      // corner together, leaving the nose and chin in the original pose.
      if (position.y > 1.20 && position.y < 1.312 && position.z > .09) {
        vec3 delta = (vec3(abs(position.x), position.yz) - vec3(.025, 1.243, .143)) / vec3(.0158, .021, .023);
        // Bring the lower lip up to the upper lip as the mouth closes.
        float lip = (1. - smoothstep(.0015, .005, abs(position.y - 1.238)))
          * smoothstep(.139, .148, position.z) * (1. - smoothstep(.012, .019, abs(position.x)));
        transformed.y += lip * (.00119 * smoothstep(.0, .81, normal.y) - .00028);
        transformed.z += lip * .00075 * smoothstep(.04, .77, normal.y);
        float smile = exp(-dot(delta, delta));
        delta.x = (abs(position.x) + .025) / .0158;
        smile += exp(-dot(delta, delta));
        smile *= 1. + 4.8 * position.x;
        transformed.y += 0.0094 * smile;
        transformed.x += .0038 * smoothstep(.0,.013,abs(position.x)) * sign(position.x) * smile;
        transformed.z += .0026 * blob(position, vec3(.045, 1.268, .131), .021);
        transformed.z -= .0037 * smile + .002 * blob(position, vec3(0., 1.25, .156), .016);
      }
      // Clothes stand off the body unevenly, so limbs and trunk are not turned on a lathe. Not the hands, face or feet,
      // and not on a sailor too far off for it to show, whose vertices are spared the sums.
      if (modelViewMatrix[3].z > -12.0) {
        float loose = step(0.47, position.y) * step(position.y, 1.14) * (1.0 - smoothstep(0.27, 0.33, abs(position.x)));
        transformed += normal * loose * (0.005 * (kitNoise(position * vec3(24.0, 38.0, 24.0)) - 0.45) * (0.4 + bunching(position)));
      }`,
    );
    shader.fragmentShader = FRAGMENT_PARS + shader.fragmentShader
      .replace("#include <map_fragment>", DETAIL)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = kitRough;")
      .replace("#include <normal_fragment_maps>", BUMP)
      .replace("#include <lights_fragment_end>", LIGHT);
  };
  material.customProgramCacheKey = () => "sabot-sailor";
}
