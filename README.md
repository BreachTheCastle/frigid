# Frigid

A board game of cards and survival across ten boards. Live site: https://breachthecastle.github.io/frigid/

- `src/app/`: the site (rules, library, character builder and sheet). Plain JavaScript, no packages needed.
- `data/v2/`: the rules, words, classes, creatures, Sigils and items it shows.
- `python3 tools/build_app.py` builds the site into `docs/`, which GitHub Pages serves.
- `npm test` checks the character maths and builds and plays all 24 classes.
- `src/app/special.js` lists what single Quirks and classes do to the numbers on the sheet.
- `tools/art/`: notes that draw the creature and item pictures.
- Fonts: Lexend, Atkinson Hyperlegible Next and OpenDyslexic, with their licences in `src/app/fonts/`.
