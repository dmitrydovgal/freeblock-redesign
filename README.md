# FreeBlock redesign

New home page for [freeblock.dev](https://freeblock.dev/): one continuous 3D shot in which the same blocks build every shape on the page.
Made with [Three.js](https://threejs.org/), Lenis and Vite.

**Live:** https://dmitrydovgal.github.io/freeblock-redesign/

## Run it

```
npm install
npm run dev
```

Then open http://127.0.0.1:5180/. `npm run build` writes the finished site to `dist/`.

## Change it

- `index.html` holds the texts and links.
- `src/gl/journey.js` holds the camera frames and the moves between sections. No two sections share a move.
- `src/gl/formations/` holds the shapes that the blocks build.
- `src/styles/film.css` is the layout over the 3D scene. `src/styles/main.css` holds the basics and the plain page shown when 3D is not available.

Every push to `main` publishes the site.

The enquiry form posts to `/api/order`, so it works only on freeblock.dev. On the live link above it shows an error message.
