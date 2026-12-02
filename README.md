# gamatutor — Animation Studio

A browser-based 2D animation editor (a Gamatutor remake for a Gen-Z audience), written in plain HTML, CSS and JavaScript. There is no backend and no build step. Playback uses [Anime.js](https://animejs.com/) from a CDN.

## Run it

```sh
python3 -m http.server
```

Then open <http://localhost:8000>. On Windows the command may be `python -m http.server`.

## Features

- Project setup: canvas presets or custom size, frame rate, duration (up to 10 minutes), solid or transparent background
- Objects: rectangle, ellipse, polygon, text, freehand path, imported SVG or image
- Appearance: fill colour; for rectangle, ellipse and polygon also stroke colour and width, fill opacity and "no fill"
- Animatable properties: position, scale, rotation, skew (X and Y) and opacity
- A pivot point per object, used as the origin for rotation, scale and skew
- Dope-sheet timeline with keyframes, easing presets, auto key, looping and zoom
- Layers (rename, hide, reorder), duplicate, undo and redo
- Autosave in the browser; save and open projects as `.json`
- Preview, export to self-contained animated HTML, export the current frame as SVG
- Keyboard shortcuts (press `?` in the editor)

## Transforms

Each object is drawn as `translate(position + pivot) rotate skewY skewX scale translate(-pivot)`. The pivot is measured from the object's position. Each skew is a pure shear, so skewing never changes an object's area. Strokes are transformed together with the shape.

## Example: Euclid's proof

[examples/pythagoras-euclid.json](examples/pythagoras-euclid.json) is a 47 s, 1080 x 1920 remake of "Pythagorean theorem: Euclid's proof reimagined".

1. Run the app and click **Create project** (any settings).
2. Choose **File > Open project...** (`Ctrl+O`) and pick `examples/pythagoras-euclid.json`. This replaces the autosaved project, so save a copy of yours first.
3. Press `Space` to play, or click **Preview**.

| Time | What happens |
| --- | --- |
| 00:00-00:20 | The triangle, the squares a² and b², the outline square c² and the labels appear |
| 00:21-00:24 | Both squares shear into parallelograms |
| 00:25-00:28 | The parallelograms rotate 90° towards c² |
| 00:29-00:32 | They shear again into two rectangles that fill c² exactly |
| 00:33-00:47 | Conclusion: a² + b² = c² |

The triangle is a 3-4-5 triangle (270, 360, 450 px). Each shaded square has its position on the end of the hypotenuse, so one fixed pivot serves the shear, the rotation and the second shear. Only rotation and skew change its shape, so its area stays the same on every frame.

## Project files

**File › Save a copy (.json)** downloads the project and **File › Open project…** loads it again. Projects saved by earlier versions still load; missing fields get default values.
