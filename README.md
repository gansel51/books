# Griffin's Book Nook

A static site of the books I own, read and recommend, built from my Goodreads export. The site is everything in `docs/`.

## Refresh the books

1. On Goodreads, go to My Books > Import and export, click **Export Library**, and download the file.
2. Replace `data/goodreads_library_export.csv` with it.
3. Run `python3 utilities/build_library.py` (Python 3.9+, nothing to install). It rebuilds `docs/assets/library.json` and downloads missing covers from Open Library. Add `--no-covers` to skip the downloads.
4. Check the site with `python3 -m http.server -d docs`, then commit.

## Change the picks

Edit `data/picks.json`. Each pick must be a book I've read and either rated five stars or put on my `favorites` shelf; the build stops and lists any that aren't. If a title matches two books, use `{"title": "...", "author": "..."}`.

Each shelf has an object on top of its bookcase (dragon, owl, potions and so on). They are matched by shelf name in `CURIOS` at the top of the bookcase code in `docs/site.js`; a shelf that isn't listed gets potions.

The home page's five come from the Goodreads `essential-five` shelf.

To replace a wrong cover, add the right edition's ISBN to `data/cover_isbns.json`, delete the old file from `docs/images/covers/`, and build again. The build keeps covers it already has.
