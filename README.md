# Gallery

Big photographs on black. Swipe or arrow right through them; one button flips to a grid of everything. No words on the page.

## Posting a photo (the whole process)

1. Open your repo on github.com → `photos` folder → **Add file → Upload files**.
2. Drag in your JPEGs (or TIFF/PNG). Click **Commit changes**.
3. Done. The site rebuilds itself and the new photos appear first, usually within a few minutes.

To remove one, delete it from `photos` the same way. Works from a phone browser too.

**Name files with words** — the filename becomes the hidden search text for that image.
`leica-m6-tri-x-monument-ave.jpg` → alt text "Leica m6 tri x monument ave" and a file URL search engines can read.
Camera names like `IMG_1234.jpg` or `DSCF0193.jpg` still work; they get the generic description from the config.

Export at full resolution (long edge 4000–6000px), sRGB or Display P3, max-quality JPEG. GitHub's web uploader takes files up to 25 MB each.

## One-time setup (≈10 minutes)

1. Create a free GitHub account and a new **public** repository (e.g. `gallery`).
2. Upload everything in this folder to it (drag the contents onto the repo page; include the hidden `.github` folder — or use GitHub Desktop).
3. In the repo: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. **Address: michaelsimon.me** (the `CNAME` file in this folder already says so).
   - Wherever michaelsimon.me is registered (Squarespace Domains, GoDaddy, etc.), open its **DNS settings**. Remove any existing parking or forwarding records for the bare domain and `www`, then add:
     - four `A` records, host `@`, values `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
     - one `CNAME` record, host `www`, value `YOUR-GITHUB-USERNAME.github.io`
   - In GitHub **Settings → Pages**, enter `michaelsimon.me` as the custom domain, wait for the DNS check to pass (minutes to a few hours), then tick **Enforce HTTPS**.
   - Changing the address later: edit `CNAME` and `siteUrl`, and point the new domain's DNS the same way.
5. Edit `site.config.json` if anything should change (title, description, keywords, order).

## Photo descriptions (descriptions.txt)

Each photo can have a few words of description that only search engines and screen readers see. Open `descriptions.txt` on GitHub, click the pencil, and write one line per photo:

`_88A3530-Edit.jpg: railroad tracks from an overpass, Richmond, Virginia | Leica M6, Kodak Tri-X film`

Describe what's in the frame and where, in plain words; camera and film after the `|` are optional. The part before `|` also names the image file, so put the place early. A photo with no line uses its filename's words, or "Photograph by Michael Simon" for camera numbers. The descriptions also name each image file, which helps Google Images.

## Settings — `site.config.json`

| Key | What it does |
|---|---|
| `title`, `description`, `keywords` | Browser-tab title and search/social text. Never shown on the page. |
| `siteUrl` | Your live address. Used for the sitemap, share previews and canonical URL. |
| `defaultAlt` | Search text for photos whose filename is just a camera number. |
| `copyright` | Written into every image file's metadata and the structured data. |
| `sameAs` | Optional profile links (e.g. a Flickr or Leica Fotografie page) to tie your identity together for Google. |
| `order` | `newest` (latest upload first), `oldest`, or `name` (prefix files `01-`, `02-` … to sequence by hand). |
| `quality` | AVIF quality, 0–100. 72 with full 4:4:4 color is visually lossless for most work. |
| `widths` | Sizes generated; each screen downloads only the one it needs, up to 3072px wide — full sharpness on 4K screens. |
| `credit` | The one line of text on the site, shown small beneath the grid view only. Delete the line to remove it. |
| `email` | Shows a small envelope icon (bottom left) that opens an email to you. Delete the line to remove it. |
| `goatcounter` | Your GoatCounter code (the `yourname` in yourname.goatcounter.com) to turn on visit stats. Leave empty or delete for none. |
| `protect` | Turns off right-click → save on images. A deterrent only. |

## Viewer controls

Swipe, trackpad, mouse wheel, ← → arrows, or the edge chevrons. **G** or the bottom-right icon opens the grid; tap any photo to jump to it. **F** goes fullscreen. The envelope opens an email to you. Controls fade when the mouse rests. Every photo has its own link (`/#5`).

## Image quality

Each photo is rendered as AVIF at 640–3072px with full-resolution color (no chroma subsampling) and its color profile intact, plus a high-quality JPEG fallback. Camera EXIF and GPS are stripped; your name and copyright are embedded. Renders are cached, so only new photos are processed (a few seconds each).

Space: grainy film scans run about 1.5–2 MB of renders per photo, so GitHub Pages' 1 GB limit holds roughly 500 photos. Past that, the same `dist` folder deploys unchanged to Cloudflare Pages, which has no total-size cap.

## Search (SEO)

The page shows no words, but search engines read: the page title and description, alt text for every image (from filenames), Schema.org `ImageGallery` data naming you as creator with copyright on each image, Open Graph tags for share previews, and an image sitemap.

After launch: add the site to **Google Search Console** and submit `https://michaelsimon.me/sitemap.xml`. Link to it from your Squarespace site (menu or footer) and your social bios. After that, the biggest lever for an image-first site is links from where your audience already is — your bio on photo forums and communities, Leica and film-photography groups, zines or shows that feature your work.

## Local preview (optional)

Needs Node 20+: `npm install`, then `npm run preview`.

## Visit stats (optional)

Free, cookie-free counts via GoatCounter: sign up at goatcounter.com, pick a code, and put it in `site.config.json` as `"goatcounter": "yourcode"`. Your dashboard at yourcode.goatcounter.com shows visits, where people came from, screen sizes and countries, plus an event for each photo looked at for 2+ seconds (`photo/...`), so you can see which pictures hold attention. Nothing appears on the page.
