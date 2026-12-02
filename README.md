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

## Project files

**File › Save a copy (.json)** downloads the project and **File › Open project…** loads it again. Projects saved by earlier versions still load; missing fields get default values.
