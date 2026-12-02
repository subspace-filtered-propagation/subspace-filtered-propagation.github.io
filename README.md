# subspace-filtered-propagation.github.io

Homepage of the paper

> V. T. Pham, "Subspace-Filtered Error Propagation in Deep Low-Rank Compressed
> Networks," *IEEE Signal Processing Letters*, vol. 33, pp. 4416–4420, 2026.
> [doi:10.1109/LSP.2026.3749562](https://doi.org/10.1109/LSP.2026.3749562)

Live at <https://subspace-filtered-propagation.github.io/>. Code and results of the
paper: <https://github.com/vantienpham/subspace-filtered-propagation>.

## Layout

| path | content |
|---|---|
| `index.html` | the page: text, mathematics (KaTeX) and the containers of the figures |
| `assets/css/style.css` | all styles, light and dark |
| `assets/js/charts.js` | a small SVG chart kit (line charts, tooltips, legends) |
| `assets/js/app.js` | every interactive figure |
| `assets/js/data.js` | the numbers behind the figures, generated (do not edit) |
| `assets/img/og.png` | link-preview image, rendered from `tools/og.html` |
| `tools/export_data.py` | writes `assets/js/data.js` from the experiment results |

The site is static: no build step, no external requests. GitHub Pages serves the
`main` branch as is (`.nojekyll` turns off Jekyll).

## Updating the numbers

Every number in the figures comes from the result files of the code repository:

```bash
python tools/export_data.py /path/to/subspace-filtered-propagation/exp/results
```

## Local preview

```bash
python3 -m http.server 8000     # then open http://localhost:8000
```

Opening `index.html` directly from disk also works, but browsers block the web fonts
from `file://` pages.

## Third-party files

- KaTeX 0.16.47 (`assets/vendor/katex`), MIT license, see `assets/vendor/katex/LICENSE`.
- Instrument Sans and Sofia Sans Condensed (`assets/fonts`), SIL Open Font License 1.1,
  see `assets/fonts/OFL-*.txt`.
