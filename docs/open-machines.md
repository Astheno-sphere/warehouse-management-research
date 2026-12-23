# Open machines for the Solwr story

Generated: 2026-12-21. Data: [`library/open-machines.json`](../library/open-machines.json). By Buffy (Freebuff) for issue #1.

World-class open-source machines, models and libraries closest to the Solwr Robotics story: **Grab** (autonomous case picker, cases up to 30 kg, ambient and fresh grocery distribution) and **Sort** (empty-pallet sorter, 300 pallets/hour standard, 600+ scalable). Solwr Robotics is in Alesund; WITRON acquired Solwr Robotics on 17 Nov 2026.

## Licence rule

Metadata and permissively licensed assets only. The SPDX licence sits on each machine (mixed-licence repos note the per-path map). Grab and Sort are patented/proprietary: study them as problems, never copy their geometry. No binaries are committed; the manifest pins URL + size + sha256 and `scripts/fetch_open_machines.py` downloads them.

## Verified machines (11)

| Id | Repo | Role | Licence | Stars | Last push | Assets |
| --- | --- | --- | --- | --- | --- | --- |
| `openamrobot-hw` | [openAMRobot/openamr-platform-hw](https://github.com/openAMRobot/openamr-platform-hw) | amr-base-hardware | CERN-OHL-P-2.0 | 47 | 2026-12-14 | 5 |
| `openamrobot-sw` | [openAMRobot/openamr-platform-sw](https://github.com/openAMRobot/openamr-platform-sw) | amr-software-stack | MIT | 225 | 2026-12-14 | 6 |
| `stretch-urdf` | [hello-robot/stretch_urdf](https://github.com/hello-robot/stretch_urdf) | mobile-manipulator-urdf | Clear-BSD | 16 | 2026-06-05 | 4 |
| `ur-ros2-description` | [UniversalRobots/Universal_Robots_ROS2_Description](https://github.com/UniversalRobots/Universal_Robots_ROS2_Description) | robot-arm-urdf | BSD-3-Clause | 383 | 2026-12-08 | 4 |
| `tiago-robot` | [pal-robotics/tiago_robot](https://github.com/pal-robotics/tiago_robot) | mobile-manipulator-urdf | Apache-2.0 | 74 | 2026-11-18 | 4 |
| `robotiq-hande` | [macmacal/robotiq_hande_description](https://github.com/macmacal/robotiq_hande_description) | gripper-urdf-cad | Apache-2.0 | 33 | 2025-08-25 | 5 |
| `so-arm102` | [roboninecom/SO-ARM102](https://github.com/roboninecom/SO-ARM102) | low-cost-arm-hardware | CC-BY-4.0 | 453 | 2026-12-20 | 4 |
| `sick-safetyscanners2` | [SICKAG/sick_safetyscanners2](https://github.com/SICKAG/sick_safetyscanners2) | safety-sensing | Apache-2.0 | 45 | 2026-11-17 | 5 |
| `rmf` | [open-rmf/rmf](https://github.com/open-rmf/rmf) | fleet-orchestration | Apache-2.0 | 475 | 2026-11-12 | 2 |
| `openwms` | [openwms/org.openwms](https://github.com/openwms/org.openwms) | wms | Apache-2.0 | 779 | 2026-07-13 | 3 |
| `modernwms` | [fjykTec/ModernWMS](https://github.com/fjykTec/ModernWMS) | wms | Apache-2.0 | 1834 | 2025-06-22 | 2 |

## Story mapping

### `openamrobot-hw` - openAMRobot/openamr-platform-hw
CERN-OHL-P-2.0 (LICENSE checked; NOTICE.md adds attribution rules for third-party parts). Mobile-base hardware: mechanical and electrical designs, CAD, BOMs, wiring, manufacturing. 99 STEP, 46 STL, 46 images. Pinned commit `00381494630dd5dd376c02b277d33ac600e379d1`.
**Solwr mapping:** open AMR base for moving totes, cases or pallet carriers between picking and sort areas. Closest open starting point for a mobile platform that carries a manipulator or shelf. It is a base, not a case picker and not a pallet sorter.

### `openamrobot-sw` - openAMRobot/openamr-platform-sw
MIT (LICENSE checked; NOTICE.md lists third-party notices). ROS 2 Jazzy stack: simulation, Nav2, SLAM, docking, control, drivers, bringup; 6 URDF/xacro, 22 visual STL meshes, 23 images. Pinned commit `19c62eb7dc374c442bcc93a541002bb460cce206`.
**Solwr mapping:** navigation, docking and bringup layer for the base. Pairs with Open-RMF for fleet dispatch. Reference for a Grab-like mobile picker or Sort pallet carrier to find its docking station.

### `stretch-urdf` - hello-robot/stretch_urdf
Clear BSD License (LICENSE.md checked; GitHub API says NOASSERTION because Clear BSD is not in its list). URDFs and meshes for Hello Robot Stretch mobile manipulators; 81 URDF/xacro, 251 STL/DAE. Pinned commit `c8c6e27e1f87db126118049f22611399253cbe2b`.
**Solwr mapping:** world-class mobile manipulator with a prismatic lift arm and gripper. Closest open analogue to the posture of a mobile case handler, but payload is about 2 kg against Grab's 30 kg cases. Use the joint layout for reach and workspace study; design the 30 kg load path separately.

### `ur-ros2-description` - UniversalRobots/Universal_Robots_ROS2_Description
BSD-3-Clause (LICENSE checked; some vendor mesh folders have their own LICENSE.txt). Official ROS 2 URDF for UR3e to UR20/UR30 class arms; 8 URDF/xacro, 76 STL, doc images. Pinned commit `d2d53bb3dd80ff343852c01464474fd2aee18453`.
**Solwr mapping:** industrial cobot arm side of a case-picking cell. UR20/UR30 class arms sit near the payload class of a 30 kg case. Combine with the Robotiq Hand-E URDF and a mast/base for Grab-like reach studies in MoveIt, Rhino or ANSYS.

### `tiago-robot` - pal-robotics/tiago_robot
Apache-2.0 (LICENSE checked). TIAGo mobile manipulator ROS 2 description (base, torso lift, arm, sensor head); 14 URDF/xacro, 41 STL. Pinned commit `734095ca1844d989c50033833b90c44f6a9264b1`.
**Solwr mapping:** reference architecture for base + torso lift + arm + sensor head in one ROS 2 description. Study packaging, sensor placement and safety zoning around a mobile case handler.

### `robotiq-hande` - macmacal/robotiq_hande_description
Apache-2.0 (LICENSE checked). Community repo for Robotiq Hand-E: meshes, URDF, FreeCAD models (hande.dae 4.9 MB, hande_step.FCStd 4.5 MB); 4 URDF/xacro. Pinned commit `5ae8b97068f8a1136d37dd476b72bafc2b1cdfb0`.
**Solwr mapping:** small electric parallel gripper to mount on UR/TIAGo models for grasp simulation and end-effector mounting study. Hand-E is far below a 30 kg case payload: a kinematic and mounting reference, not a clamp or vacuum design for Grab.

### `so-arm102` - roboninecom/SO-ARM102
Mixed per-path licence map in LICENSING.md: HARDWARE-LICENSE.txt is CERN-OHL-P-2.0, design files CC-BY-4.0 per GitHub API, software under SOFTWARE-LICENSE.txt (check the map per file). 3D-printable small arm, successor of SO-ARM100/101; 7 URDF, 44 STEP, 53 STL, 48 images. Pinned commit `c5acaa513d1543d25c241ab6d157e25309b7f916`.
**Solwr mapping:** low-cost platform for arm control, teach/record and gripper experiments. Not industrial; no path to a 30 kg case. Good for a cheap prototype of the pick motion before spending on industrial arms.

### `sick-safetyscanners2` - SICKAG/sick_safetyscanners2
Apache-2.0 (LICENSE.txt checked). Official SICK ROS 2 driver and description for microScan3, nanoScan3, outdoorScan3; 4 URDF/xacro, 2 STL, 1 DAE mesh. Pinned commit `dc30114a5d17e8ab291b187d80705a89d6e735a5`.
**Solwr mapping:** safety sensing for people near a picking cell or pallet sorter. Verified driver plus nanoScan3 model for a safety-zone prototype around Grab-like or Sort-like equipment, and field-set logic in ROS 2.

### `rmf` - open-rmf/rmf
Apache-2.0 (LICENSE checked). Open-RMF root repository for multi-robot fleet coordination, traffic and task dispatch (meta repo; code in sibling open-rmf repositories). Pinned commit `146c053b61bc6d8db77ed37f6bb6a4a7d448f12f`.
**Solwr mapping:** fleet layer that turns WMS tasks into robot jobs and manages traffic between AMRs and fixed cells: the software seam where WMS orders meet robots that move cases to Grab or empty pallets to Sort.

### `openwms` - openwms/org.openwms
Apache-2.0 (LICENSE checked). OpenWMS.org microservices: WMS, TMS, material flow, core; Java/Spring Boot. Pinned commit `9d263bf65ec75301e0302539ae7bf581412742b8`.
**Solwr mapping:** serious WMS reference for order, slotting and material-flow logic behind case picking and pallet sorting. Pair with Open-RMF to study the WMS-to-fleet interface.

### `modernwms` - fjykTec/ModernWMS
Apache-2.0 (LICENSE checked). Simple, complete WMS (inventory, inbound, outbound, stock), Vue frontend + .NET backend. Pinned commit `1837e17e6017f3cb6aea93437d2370659ee9392b`.
**Solwr mapping:** lighter WMS reference for a small grocery or 3PL site: outbound order flow and stock moves that a case picker or pallet sorter would serve. Not real-time robot control.

## Not included (checked and dropped)

- `aws-robotics/aws-robomaker-small-warehouse-world`: archived (AWS RoboMaker support ended 10 Sep 2025), README says do not use in production; no LICENSE file found in the checked tree.
- Small vacuum/clamp gripper CAD repos (for example `Senki16/pneumatic-vacuum-gripper`): no licence file, 0 to 2 stars; not world-class.
- `zchiotis/machine-vision-pi` (Condor Palletizing studio): GPL-3.0, 0 stars; too weak.
- `doujichao/palletizer`: Apache-2.0, 0 stars, no CAD/image assets verified; unproven.

## Gaps

- No open-source 30 kg case-picking robot and no open-source empty-pallet sorter were found. Grab and Sort are patented/proprietary; nothing here copies their mechanisms.
- No permissively licensed industrial clamp or vacuum gripper for 30 kg cases was found. Robotiq Hand-E is a small parallel gripper (mounting/kinematics reference only); SO-ARM 102 is hobby class.
- OpenAMRobot (2026) and SO-ARM 102 are active but young: prototypes to verify, not series-production designs.
- Robotiq Hand-E is a third-party community description. Universal Robots, PAL Robotics, SICK and Open-RMF are official organisation repos.

## How to fetch

No binaries are committed. The manifest pins each file to a commit SHA, raw URL, byte size and sha256 (44 assets, 11 machines). Download on demand:

```bash
python scripts/fetch_open_machines.py --list
python scripts/fetch_open_machines.py --only ur-ros2-description robotiq-hande
python scripts/fetch_open_machines.py                 # all listed assets into assets/open-machines/
python scripts/fetch_open_machines.py --licences-only # licence and notice files only
```

Default destination: `assets/open-machines/<machine-id>/<repo path>` (gitignored). The script checks size and sha256 and fails on mismatch.

## Verification status

- Repo metadata (stars, licence field, last push, description) from the GitHub API on 2026-12-21.
- File lists and counts from `git ls-tree -r` on a blobless shallow clone of each repo on 2026-12-21.
- Every listed asset downloaded from raw.githubusercontent.com at the pinned commit; byte size and sha256 recorded from that download.
- Licence names checked against licence file text where the API was ambiguous (Stretch: Clear BSD; SO-ARM 102: per-path map).
- Not done here: opening CAD files in Rhino/SolidWorks/Onshape, importing URDFs into ROS/Gazebo, or judging geometric accuracy against the real machines.

## Notes for reuse

- Grab and Sort are patented/proprietary. Nothing here copies their mechanisms; the items are study references for surrounding building blocks (base, arm, gripper mount, safety sensing, fleet, WMS).
- Keep NOTICE files when reusing: OpenAMRobot has NOTICE.md; SO-ARM 102 has a per-path licence map.

Evidence boundary: reported, calculated, simulated, assumed, proposed. No production telemetry or released work instruction is claimed.
