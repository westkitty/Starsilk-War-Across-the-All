# Forge Observation Lab verification

Pinned baseline: `162ac9671b3881e29f3f810a3e09e98cca7cb6db`.

| Verification | Result |
| --- | --- |
| Normal Vite production build | Passed TypeScript and all three HTML entries. The existing Three.js-sized bundle produces a chunk-size warning, not a build failure. |
| Repository provenance/privacy check | Passed. The 65 original DRAXIS entries are unchanged and all fourteen Forge GLB hashes matched. |
| Khronos glTF Validator | Fourteen GLBs, zero errors and zero warnings. |
| Vitest | 90/90 in 16 files with `npm test -- --maxWorkers=1 --testTimeout=30000`. The first concurrent/default-timeout run timed out in two existing heavy simulation tests; no tests or production timeout defaults were changed. |
| Existing campaign entry | Chromium opened Tools → Director & Replay, clicked the new link, and loaded the native workshop in a second tab. The existing campaign URL stayed unchanged. |
| Native 390px WebGL browser | All seven interactions exercised on the actual production route. Gate crossing, relay state, ship scale, shell movement, cargo, both JSON downloads, and lighting compared as implemented. The malformed fixture check refused loading. See [browser-proof.json](./browser-proof.json). |

Browser proof used Chromium with SwiftShader. This verifies actual asset render and interaction behavior, not performance, visual approval, physical Android or Mac devices, or a public release. No external network requests, page exceptions, or unexpected HTTP responses were observed in the native exhibit pass.
