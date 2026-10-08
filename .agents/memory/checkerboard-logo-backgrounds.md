---
name: Checkerboard logo backgrounds
description: Remove checkerboard backgrounds from logos without damaging enclosed white design details.
---

When an uploaded logo appears on a checkerboard, first determine whether the pattern is actual transparency or opaque pixels. If it is baked into the image, remove the edge-connected background rather than globally keying light colors.

**Why:** A global white/light-gray color key can erase white lettering or shield interiors that are part of the logo.

**How to apply:** Inspect alpha and corner pixels, remove only background regions connected to the outer edge, and verify the result on a contrasting background before replacing the app asset.
