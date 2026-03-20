## Extension Icons

Replace the placeholder SVG icons with proper PNG icons before publishing:

- `icon16.png` - 16x16 (toolbar)
- `icon48.png` - 48x48 (extensions page)
- `icon128.png` - 128x128 (Chrome Web Store)

Recommended: Use a timer/clock icon in Kerika's brand colors.

To generate PNGs from SVGs:
```bash
# Using Inkscape
inkscape -w 16 -h 16 icon.svg -o icon16.png
inkscape -w 48 -h 48 icon.svg -o icon48.png
inkscape -w 128 -h 128 icon.svg -o icon128.png

# Or using ImageMagick
convert -background none -resize 16x16 icon.svg icon16.png
convert -background none -resize 48x48 icon.svg icon48.png
convert -background none -resize 128x128 icon.svg icon128.png
```
