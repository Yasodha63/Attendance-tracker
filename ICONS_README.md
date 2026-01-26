# PWA Icons Setup

The PWA requires icon files for the install prompt. You need to create:

- `public/icon-192.png` (192x192 pixels)
- `public/icon-512.png` (512x512 pixels)

## Quick Setup Options:

### Option 1: Use Online Generator
1. Go to https://www.pwabuilder.com/imageGenerator
2. Upload `public/icon-placeholder.svg` or any 512x512 image
3. Download generated icons
4. Place `icon-192.png` and `icon-512.png` in `public/` directory

### Option 2: Use ImageMagick
```bash
# Convert SVG to PNG (if you have ImageMagick)
magick public/icon-placeholder.svg -resize 192x192 public/icon-192.png
magick public/icon-placeholder.svg -resize 512x512 public/icon-512.png
```

### Option 3: Use Online Converter
1. Use https://convertio.co/svg-png/ or similar
2. Convert `icon-placeholder.svg` to PNG
3. Resize to 192x192 and 512x512
4. Save as `icon-192.png` and `icon-512.png` in `public/`

### Option 4: Create Simple Icons (Code)
You can create simple colored squares with text using any image editor:
- Size: 192x192 and 512x512
- Background: #2563eb (blue)
- Text: "A" (white, large, centered)

The app will work without icons, but PWA install prompts will look better with proper icons.
