# Replication summary

Generated 2026-12-12T01:03:05.079Z from `e2e/results/`.
Browser: chromium 159.0.8154.58.

## E1b: routing (paper Table `tab:replication`)

| Row | Runs | Angular versions observed | Rendered | Boundary back divergent | MFE->MFE back divergent | CAR | Diagnosed | Foreign history writes | Bootstrap errors |
|---|---|---|---|---|---|---|---|---|---|
| S1 & 20.0.0 & no (`S1-mfe1-nozone`) | 5 | MFE-1 20.0.0; SHELL 21.2.6 | 0/10 | 0/5 | -- | 1 | 10/10 | 0-0 per run | NG0908 |
| S1 & 20.0.0 & yes (`S1-mfe1-zone`) | 5 | MFE-1 20.0.0; SHELL 21.2.6 | 10/10 | 5/5 | -- | 2 | 5/5 | 1-1 per run | -- |
| S1 & 21.2.6 (control) & no (`S1-mfe2-nozone`) | 5 | MFE-2 21.2.6; SHELL 21.2.6 | 10/10 | 5/5 | -- | 2 | 5/5 | 1-1 per run | -- |
| S1 & 21.2.6 (control) & yes (`S1-mfe2-zone`) | 5 | MFE-2 21.2.6; SHELL 21.2.6 | 10/10 | 5/5 | -- | 2 | 5/5 | 1-1 per run | -- |
| S1 & 20.3.19 & no (`S1-mfe3-nozone`) | 5 | MFE-3 20.3.19; SHELL 21.2.6 | 0/10 | 0/5 | -- | 1 | 10/10 | 0-0 per run | NG0908 |
| S1 & 20.3.19 & yes (`S1-mfe3-zone`) | 5 | MFE-3 20.3.19; SHELL 21.2.6 | 10/10 | 5/5 | -- | 2 | 5/5 | 1-1 per run | -- |
| S1 & 22.2.0 & no (`S1-mfe4-nozone`) | 5 | MFE-4 22.2.0; SHELL 21.2.6 | 10/10 | 5/5 | -- | 2 | 5/5 | 1-1 per run | -- |
| S1 & 22.2.0 & yes (`S1-mfe4-zone`) | 5 | MFE-4 22.2.0; SHELL 21.2.6 | 10/10 | 5/5 | -- | 2 | 5/5 | 1-1 per run | -- |
| S2 & four x 21.2.6 & no (`S2-homogeneous-nozone`) | 5 | MFE-1 21.2.6; MFE-4 21.2.6; SHELL 21.2.6 | initial load 5/5 | 10/10 | -- | 3 | 10/10 | 5-5 per run | -- |
| S2 & all four & no (`S2-mixed-nozone`) | 5 | MFE-1 20.0.0; MFE-4 22.2.0; SHELL 21.2.6 | initial load 0/5 | 10/10 | -- | 2 | 15/15 | 2-2 per run | NG0908 |
| S2 & all four & yes (`S2-mixed-zone`) | 5 | MFE-1 20.0.0; MFE-4 22.2.0; SHELL 21.2.6 | initial load 5/5 | 10/10 | -- | 3 | 10/10 | 5-5 per run | -- |
| S3 & four x 21.2.6 & no (`S3-homogeneous-nozone`) | 5 | MFE-1 21.2.6; MFE-4 21.2.6; SHELL 21.2.6 | 10/10 | -- | 5/5 | 3 | 5/5 | 3-3 per run | -- |
| S3 & all four & yes (`S3-mixed-zone`) | 5 | MFE-1 20.0.0; MFE-4 22.2.0; SHELL 21.2.6 | 10/10 | -- | 5/5 | 3 | 5/5 | 3-3 per run | -- |
| S2, UHS+guard & all four & yes (`S2-mixed-zone-uhs+guard`) | 5 | MFE-1 20.0.0; MFE-4 22.2.0; SHELL 21.2.6 | initial load 5/5 | 0/10 | -- | 3 | -- | 0-0 per run | -- |
| S3, UHS+guard & all four & yes (`S3-mixed-zone-uhs+guard`) | 5 | MFE-1 20.0.0; MFE-4 22.2.0; SHELL 21.2.6 | 10/10 | -- | 0/5 | 3 | -- | 0-0 per run | -- |
| control-S1-mfe1-classic-script (`control-S1-mfe1-classic-script`) | 1 | SHELL 21.2.6 | 0/2 | 0/1 | -- | 1 | 1/2 | 0-0 per run | -- |
| control-S1-mfe2-router-not-started (`control-S1-mfe2-router-not-started`) | 1 | MFE-2 21.2.6; SHELL 21.2.6 | 2/2 | 0/1 | -- | 1 | -- | 0-0 per run | -- |
| explore-S2-mixed-zone-guard (`explore-S2-mixed-zone-guard`) | 1 | MFE-1 20.0.0; MFE-4 22.2.0; SHELL 21.2.6 | initial load 1/1 | 0/2 | -- | 3 | -- | 0-0 per run | -- |
| explore-S2-mixed-zone-uhs (`explore-S2-mixed-zone-uhs`) | 1 | MFE-1 20.0.0; MFE-4 22.2.0; SHELL 21.2.6 | initial load 1/1 | 0/2 | -- | 3 | -- | 3-3 per run | -- |

NSDR (boundary-crossing back navigations that diverged, rows with a started MFE router): 60/60 = 1.00

## E2/E3: token resolution (paper Table `tab:token-strategies`)

Browser: chromium 159.0.8154.58. Tailwind CSS: 4.2.2.

| Strategy | Root, declares own | Root, declares nothing | Local, declares own | Local, declares nothing | Moves when another unit writes at root? |
|---|---|---|---|---|---|
| A | green | green | transparent | transparent | own: yes, nothing: yes |
| B | green | green | purple | purple | own: yes, nothing: yes |
| C | purple | purple | purple | purple | own: no, nothing: no |
| D | red | green | red | transparent | own: no, nothing: yes |

Combined vs isolated stylesheet: 16/16 identical.
RLR = 6/16 = 0.375 (cells that do not move under a foreign root declaration).
Framework-free control (index-plain.html): indirect transparent, direct red.

