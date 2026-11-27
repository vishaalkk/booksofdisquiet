# Books of Disquiet

A quirky, neo-brutalist digital library archiving a personal collection of books. Built with [Eleventy (11ty)](https://www.11ty.dev/) and vanilla JavaScript.

## Features
- **Data-Driven:** Books are fetched from Airtable at build time (`_data/books.js`).
- **Client-Side Search & Filtering:** Filter by Status, Language, Genre (nested, e.g. Fiction › Literary), Writer, or Bookstore. Every folder has a shareable URL (e.g. `#genre=poetry`).
- **Recently Acquired:** Books bought in the last four weeks, measured from the visitor's date.
- **Writer Pages:** Open any writer's folder for a dossier with portrait, facts and a quote.
- **World Map & Disk Utility:** Bookstore pins by city, an acquisition heatmap with spending, ratings and more.
- **Neo-Retro File System:** Browse your collection through a classic collapsible directory tree.
- **Quirky Details:** Hand-drawn SVG cat doodles, randomized writer portraits on every load, and brutalist polaroid styling.

## Local Development

1. Install dependencies:
   ```bash
   npm install
   ```

2. Start the local development server:
   ```bash
   npm start
   ```
   This will run Eleventy in watch mode. Open `http://localhost:8080` in your browser.

## Configuration
Create a `.env` file (also add these as GitHub Actions repository secrets):

```
AIRTABLE_API_KEY=...
AIRTABLE_BASE_ID=...
AIRTABLE_TABLE_NAME=Books
CARTO_API_KEY=...   # map tiles; restrict the key to your domain in the CARTO dashboard
```

Without `CARTO_API_KEY` (or if CARTO refuses the request) the map falls back to keyless Esri tiles.

## Adding New Books
Add them in Airtable, then push or run the workflow manually (Actions → "Deploy Eleventy site to Pages" → Run workflow) to rebuild. New authors, languages, genres, and bookstores appear in the folder tree automatically.

Store names should end with their city (`"Molasses Books, Brooklyn"`) so they land on the map. To add a new city, add an entry to `cityData` in `script.js`; the browser console lists any stores without a city pin.

## Building for Production
To generate the static HTML/CSS/JS files:
```bash
npm run build
```
This will output the final website into the `_site/` directory.

## Deployment to GitHub Pages

Since this is a completely static site, it can be hosted for free on GitHub Pages.

1. Commit and push this repository to GitHub.
2. Go to your repository **Settings** > **Pages**.
3. Under **Build and deployment**, select **GitHub Actions**.
4. GitHub should suggest the **Eleventy** workflow. Click "Configure" and commit the workflow file. 
5. Your site will automatically build and deploy every time you push to the `main` branch!