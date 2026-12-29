# The living patient: where it comes from

Used by `living-face.mjs`, `living-face-geo.mjs`, `living-face-light.mjs` and `living-exam.js` in Neûron, Otós and Ophthalmós.

| Part | Source | Licence |
| --- | --- | --- |
| Head shape, eyes, teeth and the face movements (`morphs-1.bin`, `<who>-1.bin`) | Adapted from ICT-FaceKit Light, USC Institute for Creative Technologies, https://github.com/USC-ICT/ICT-FaceKit . Three made-up people, each a mix of several of the model's shape directions, so none of them is a real person. Mesh cut, split and packed by `tools/living-face/build.py`. | MIT, text below |
| Skin, relief, pores, creases, beard shadow, iris and sclera pictures (`*.webp`) | Painted by StewardMD's own code (`tools/living-face/skin.py`, `eye.py`). No photograph was used. | StewardMD |
| Folds of shade (`<who>-ao.bin`), posters | Rendered from the above by `tools/living-face/ao.py` and the app's own renderer | StewardMD |
| Hair, brows, lashes, shirt, eye muscles, instruments, lighting | Drawn by the app at run time | StewardMD |
| three.js (`vendor/three`) | https://threejs.org | MIT, `vendor/three/LICENSE` |

The licence file of ICT-FaceKit was read in the repository itself on 29 December 2026. It allows commercial use, changes and redistribution when this notice stays with the copies:

> MIT License
> 
> Copyright (c) 2020 USC Institute for Creative Technologies
> 
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
> 
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
> 
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.
