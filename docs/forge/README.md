# Forge Observation Lab

An opt-in, same-site workshop for **Starsilk: War Across the All**. The Starsilk campaign’s Tools drawer opens it in a new tab so you do not lose the current session. It is built by the normal Vite application build at `forgelab.html`, not an iframe or wrapper around the standalone Forge experiment.

| Intake | Native behavior |
| --- | --- |
| 10-04 Research gate | Toggle the shutters and step through with buttons or with E and arrow keys focused on the scene. The closed/opening gate blocks progress; the open gate allows crossing; an occupied aperture cannot close. |
| 50-21 Fleet silhouettes | Five fitted meshes, with individual scale labels, a turntable, and the original shared-scale lineup. |
| 50-22 Cinematic beacon | Standby, transmit, and loss alter the real signal mesh. A slow pulse is opt-in and disabled by reduced motion. |
| 50-23 Archive cutaway | Lift or hide the separate shell while the inner core stays fixed; original component GLBs stay individually downloadable. |
| 50-24 Transfer port | Compare wide approach and close cargo angles, with real cargo visibility and downloadable modular parts. |
| 50-25 Six-shot board | Select the six source compositions, play the hard-cut reel, or export right-handed, Y-up view matrices and lens settings. |
| 50-26 Three looks | Compare inspection, sodium dusk, and blue hour on the same 3D port and camera. Export the rig settings as JSON. |

The models are exact byte copies of original synthetic DEX//FORGE assets. This is not the Aureal Gate, a canon fleet allocation, a new campaign, or a change to the campaign. No private locations or data, editable Blender masters, external images, or soundtrack are bundled. Files are revisioned by SHA-256 in the root asset manifest. The static acquisition path is separate from the DRAXIS registry; it rejects malformed headers, byte-count mismatches, external references, and empty models. The build-time provenance check verifies the original SHA-256 for every file.

## Verification

- Use `npm run validate:assets`, `npm test`, and `npm run build`.
- Serve the production output locally and run `node scripts/e2e/verifyForgeLab.mjs http://localhost:4173/` with a local Playwright/Chromium installation. Optional `PLAYWRIGHT_MODULE` and `PLAYWRIGHT_CHROMIUM_EXECUTABLE` variables let an existing local installation be reused.
- The browser check exercises the real entry and runtime, not a download preview. A 390px Chromium viewport is not physical-device proof. A browser with no usable WebGL displays an explicit fallback and still links to the original GLBs.

## Revert boundary

Baseline: `westkitty/Starsilk-War-Across-the-All@162ac9671b3881e29f3f810a3e09e98cca7cb6db`. The workshop is a separate entry and supplies no simulation or theater imports. Reverting the implementation changes removes the Vite entry, the single Tools link, the lab and its assets, and the lab-only asset-loader addition. Shared save state was never introduced.
