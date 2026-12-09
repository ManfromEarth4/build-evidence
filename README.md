# Build Evidence

Free, browser-based tools for checking what changed between two game builds. [Open the toolbox](https://manfromearth4.github.io/build-evidence/).

| Tool | Bring | Take away |
| --- | --- | --- |
| [Clip Verdict](https://manfromearth4.github.io/build-evidence/clip-verdict/) | A baseline clip, a revised clip, and one design question | A single-reviewer verdict, a timestamped observation, and the revealed clip mapping in Markdown |
| [Frame Budget](https://manfromearth4.github.io/build-evidence/frame-budget/) | One or two frame-time CSVs, a target FPS, and the allowed miss rate | Tail percentiles, a frame budget result for each capture, and a Markdown report with the capture context |

Both tools have sample data. Your files stay on your device. The site has no accounts, analytics, or paid services. Export the Markdown before closing the tab if you want to keep a result.

## Run locally

Run this from the repository root and open `http://localhost:8000`.

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory docs
```

The static site lives in `docs/` and requires no build or application dependencies. GitHub Pages publishes that directory from `main`. The optional `scripts/make-demo.py` generator uses Pillow and imageio-ffmpeg to re-create the original clips and cover. This checkout embeds the demo media so the tools can run without fetching video from another host.

## Reading the results

- Clip Verdict measures one person’s perception of the recordings. Match the route, start point, and capture settings across clips. Use an interactive playtest to evaluate controls and input feel.
- Frame Budget reads the numeric column and unit you select. Compare the same type of frame-time measurement across runs. Match the route, hardware, settings, and capture window when drawing conclusions about a build change.

The source code and original sample footage are available under the [MIT license](LICENSE).
