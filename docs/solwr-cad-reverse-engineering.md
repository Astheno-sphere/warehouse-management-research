# Solwr CAD from public images and features: evidence-led study

Question: what CAD can be reconstructed honestly from public Solwr/WITRON
features and images, and what remains unknown?

Method: target, question, observations, unknowns, reconstruction,
verification. This evidence discipline is the transferable lesson from
morluto/rea. REA itself analyzes software artifacts and binaries; it does
not recover mechanical CAD from photographs, and no REA code is used here.

## Reported evidence
- Grab: mixed cases up to 30 kg; two storage levels; both aisle sides;
  openings as narrow as 24 cm; load carriers; 360 degree safety sensors;
  e-stops both sides; wireless lithium-ion charging; over 20 operating
  hours per day; ambient/fresh now, frozen and roll containers planned.
  Source: https://witron.de/en/solutions/grab
- Sort: empty pallets classified by type and quality; 300 pallets/hour
  standard, scalable to 600 or more; compact footprint.
  Sources: https://witron.de/en/solwr and library/solwr.json.

## Reconstruction
`examples/solwr-functional-study/spec.json` separates reported, assumed and
unknown values. `scripts/build_solwr_functional_study.py` builds an original
parametric design-around: Grab mobile base, EUR-size load carrier, twin mast,
22 cm slim arm envelope, fork/clamp case interface, corner safety sensing,
side e-stops and charge receiver; Sort infeed, four-camera 360 vision gantry,
transfer, three grade lanes and reject gate.

Images can constrain visible proportions only when a known reference such as
a pallet or rack bay is in frame. Perspective, occlusion and marketing renders
make those estimates, not measurements.

## Unknown, therefore not claimed
Exact envelope, patented arm kinematics, gripper internals, drive layout,
materials, tolerances, mass, pick rate, safety architecture and OEM geometry.
This is not Solwr CAD and must not be presented as such.

## Verification
Run the builder with CadQuery. It exports STEP, re-reads it, and reports solid
count and bounding box. A passing export proves our study geometry is valid;
it does not prove similarity to the manufactured machine.


## Grab page media evidence, 24 Dec 2026
Page inspected: https://www.solwr-robotics.com/products/grab
Six product images and one embedded 72-second video were identified. Media
was inspected in place, not downloaded into this repo or republished.
Visible architecture: tall narrow tower, low carrier deck, inverted-U cable
chains, lateral arm, rotary wrist, twin-prong interface, display/tablet,
top e-stop, low sensor apertures and blue edge lighting. Video cuts show
aisle travel, shelf scanning, lateral arm extension and gripper engagement;
no continuous full pick cycle was observed. CAD v2 follows that visible
architecture with inferred proportions and original detailed geometry.
