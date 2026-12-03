# gamatutor — Animation Studio

A browser-based 2D animation editor (a Gamatutor remake for a Gen-Z audience), written in plain HTML, CSS and JavaScript. You draw objects on a stage, animate them with keyframes on a timeline, and export the result as a video, a web page or an SVG. There is no build step. Projects stay in your browser or in files you save, and if you sign in they can also be saved to the optional [gamatutor server](server/README.md). Playback uses [Anime.js](https://animejs.com/) from a CDN.

## Run it

```sh
python3 -m http.server
```

Run it from the project folder, then open <http://localhost:8000>. On Windows the command may be `python -m http.server`. An internet connection is needed for Anime.js and the fonts.

## Features

- Project setup: canvas presets or custom size, frame rate, duration (up to 10 minutes), solid or transparent background
- Objects: rectangle, ellipse, polygon, text, freehand path, imported SVG or image
- Appearance: fill colour; for rectangle, ellipse and polygon also stroke colour and width, fill opacity and "no fill"
- Animatable properties: position, scale, rotation, skew (X and Y) and opacity
- A pivot point per object, used as the origin for rotation, scale and skew
- Dope-sheet timeline with keyframes, easing presets, auto key, looping and zoom
- Layers (rename, hide, reorder), duplicate, undo and redo
- Autosave in the browser; save and open projects as `.json`
- Optional accounts: save projects to the server, open them from any browser, and go back to any saved version
- Preview
- Export to video (`.webm`), self-contained animated HTML, or SVG (current frame)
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

## Video export

Choose **Export > Video (.webm)** (also under **File**). Each frame is drawn from the project data onto a hidden canvas at the project's resolution and recorded with `captureStream()` and `MediaRecorder`. It is not a screen recording, so zoom, selection and window size have no effect.

- Export runs in real time: a 47 s animation takes about 47 s.
- It pauses while the tab is hidden and continues when you return.
- **Cancel** or `Esc` stops it without downloading anything.
- On a slow machine frames may be skipped; the app tells you if more than 2% were.
- There is no audio. Use a solid background, because transparency in WebM depends on the browser and player.
- Requires a browser that can record WebM, such as Chrome, Edge or Firefox.

## Project files

**File › Save a copy (.json)** downloads the project and **File › Open project…** loads it again. Projects saved by earlier versions still load; missing fields get default values.

## Cloud saves (optional)

To save projects on a server, also start the backend in a second terminal (needs Node.js 22.13 or newer):

```sh
cd server
npm run seed     # optional: sample accounts, all with the password gamatutor123
npm start        # http://localhost:3000
```

Then click **Sign in** on the start screen or in the editor's top bar.

- **Save to cloud** (`Ctrl+S` while signed in, or **File › Save to cloud**) saves the project as a new version. The first save creates the cloud project.
- The status next to "Saved just now" shows whether the open project is in the cloud and has unsaved changes. Click it to save, or to see the version history once everything is saved.
- **File › Open from cloud…** lists your cloud projects, where you can open or delete them. **File › Version history…** opens any earlier version. Saving it makes it the newest version, and nothing is overwritten.
- If the project was saved from another tab or device in the meantime, you are asked whether to open that version or save yours as the newest.
- While signed in, the editor records which features you use (opening a project, preview, each export) for the [usage analytics](server/README.md#analytics).

Signed out, or with no server running, the editor works exactly as before. The server address is set in `index.html` (`<meta name="gamatutor-api">`). See [server/README.md](server/README.md) for the API, database and analytics.

## Code layout

The editor is plain scripts in [js/](js/), loaded in order by `index.html`. They share one global scope, so there is still no build step.

| File | What it does |
| --- | --- |
| `runtime.js` | Easings, keyframe interpolation and drawing (also embedded into the HTML export) |
| `helpers.js` | Small helpers and the icon set |
| `state.js` | Project state, undo/redo and browser autosave |
| `setup.js` | The start screen |
| `stage.js` | The stage: view, tools, selection, object model |
| `layers.js` | Layers and assets panel, onboarding, image import |
| `properties.js` | The properties panel |
| `timeline.js` | Timeline and playback |
| `menus.js` | Menus, dialogs and toasts |
| `export.js` | JSON, SVG, HTML and video export, opening project files |
| `preview.js` | The preview overlay |
| `api.js` | HTTP client for the server and the login session |
| `cloud.js` | Accounts, cloud save and open, version history, usage events |
| `boot.js` | Keyboard shortcuts and start-up |

A file may only use things from files above it while it loads. Inside functions, which run after everything has loaded, anything can be used.
