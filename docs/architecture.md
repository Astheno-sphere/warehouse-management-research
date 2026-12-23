# Architecture

```mermaid
flowchart LR
  A[Library: frontier systems] --> D[Problem selection]
  B[OpenAlex scrape: open problems] --> D
  C[GitHub fetch: permissive repos, metadata only] --> D
  D --> E[Robot spec JSON]
  E --> F[Engineering checks: tip-over, torque, battery, reach]
  F -->|fail| E
  F -->|pass| G[Generators]
  G --> G1[Rhino .3dm headless]
  G --> G2[Grasshopper data tree + component]
  G --> G3[Blender build + render]
  G --> G4[Onshape FeatureScript + REST]
  G --> G5[SolidWorks VBA macro]
  G --> G6[Ansys APDL / PyAnsys]
  G1 & G2 & G3 & G4 & G5 & G6 --> H[Gate report: fired / generated / needs licence]
```

## Rules

1. **One spec, many tools.** The robot spec JSON is the single source of
   truth. Every generator reads the same spec, so Rhino, Blender, Onshape,
   SolidWorks and Ansys models cannot drift apart silently.
2. **Checks before geometry.** A spec that fails tip-over, torque or reach
   checks never reaches a generator.
3. **Provenance on every library entry.** No source, no entry. Scraped
   problems keep their OpenAlex ID and DOI.
4. **IP boundary.** Fetching means metadata and permissively licensed
   material with licence recorded. Patented mechanisms are referenced as
   prior art to design around, never reproduced.
5. **Status honesty.** `fired` means executed and read back. `generated`
   means a script exists but needs a licence/machine to run. Nothing else
   is claimed.
6. **Safety is a spec field, not an afterthought.** Speed near people,
   stopping distance, payload and stability limits live in the spec and are
   checked like any dimension. This repo produces design studies, not
   certified machinery; ISO 3691-4 / EN ISO 12100 assessment is a human,
   accredited process.

Evidence boundary: reported, calculated, simulated, assumed, proposed. No production telemetry or released work instruction is claimed.
