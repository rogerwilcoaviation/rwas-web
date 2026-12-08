# GSB 20 review artwork

`usb-c-power-illustration.svg` is original RWAS vector artwork created from basic geometric shapes and system-font text for the GSB 20 review draft. It contains no Garmin product photograph, logo, or third-party visual asset. It is intentionally labeled as a concept and not to scale.

The website derivative is `public/images/blog/gsb-20/usb-c-power-illustration.jpg` (1600 × 900). Regenerate it with:

```sh
rsvg-convert -w 1600 -h 900 -o /tmp/gsb20-rwas-art.png artwork/gsb-20/usb-c-power-illustration.svg
sips -s format jpeg -s formatOptions 92 /tmp/gsb20-rwas-art.png --out public/images/blog/gsb-20/usb-c-power-illustration.jpg
```
