//! Find the manga panel (コマ) around a speech bubble, for the card picture.
//!
//! Panels are bounded by frame lines: long, straight, thin dark lines (with
//! or without a white gutter between neighbours). The bubble's panel is what
//! the nearest frame line on each side encloses. When no frame is found, the
//! whole page is used.

use image::{DynamicImage, GrayImage};

/// Pixel coordinates `[x0, y0, x1, y1]` in the original image.
pub type Rect = [u32; 4];

/// Detection runs on a copy at most this many pixels on its long side.
const WORK: u32 = 800;

/// The panel around `bubble` (`[x0, y0, x1, y1]`, original pixels).
pub fn find_panel(img: &DynamicImage, bubble: [f32; 4]) -> Rect {
    let (w, h) = (img.width(), img.height());
    let page = [0, 0, w, h];
    if w < 16 || h < 16 {
        return page;
    }
    // Shrink by keeping each block's darkest pixel: thin panel borders must
    // survive (averaging fades a 2 px line to paper).
    let k = w.max(h).div_ceil(WORK).max(1);
    let gray = shrink_min(&img.to_luma8(), k);
    let (sw, sh) = gray.dimensions();
    let scale = 1.0 / k as f32;
    let b = [
        (bubble[0] * scale).clamp(0.0, sw as f32) as u32,
        (bubble[1] * scale).clamp(0.0, sh as f32) as u32,
        ((bubble[2] * scale).ceil() as u32).clamp(1, sw),
        ((bubble[3] * scale).ceil() as u32).clamp(1, sh),
    ];
    let Some(found) = panel_in(&gray, b) else { return page };
    // Back to original pixels.
    let up = |v: u32, max: u32| (v * k).min(max);
    [up(found[0], w), up(found[1], h), up(found[2], w), up(found[3], h)]
}

/// `img` made `k` times smaller, each pixel the darkest of its block.
fn shrink_min(img: &GrayImage, k: u32) -> GrayImage {
    if k == 1 {
        return img.clone();
    }
    let (w, h) = img.dimensions();
    let mut out = GrayImage::from_pixel(w.div_ceil(k), h.div_ceil(k), image::Luma([255]));
    for (x, y, p) in img.enumerate_pixels() {
        let o = out.get_pixel_mut(x / k, y / k);
        o.0[0] = o.0[0].min(p.0[0]);
    }
    out
}

/// Gray level below which a pixel can be part of a panel frame line.
const INK: u8 = 90;

/// The panel around bubble `b` on the (small) gray page, or None for "use the page".
///
/// Panel frames are long, straight, thin dark lines; art rarely draws one
/// that long. From the bubble, look outwards in each direction for the
/// nearest such line across the bubble's side: the four lines bound the
/// panel (with a white gutter, the panel's own frame is the nearest line;
/// without one, the shared frame). Where none is found the panel runs to the
/// page edge. Slanted frames are not seen, which only makes the picture
/// larger.
fn panel_in(gray: &GrayImage, b: Rect) -> Option<Rect> {
    let (w, h) = gray.dimensions();
    let b = [b[0].min(w - 1), b[1].min(h - 1), b[2].clamp(b[0] + 1, w), b[3].clamp(b[1] + 1, h)];
    let top = frame(gray, b, Dir::Up);
    let bottom = frame(gray, b, Dir::Down);
    let left = frame(gray, b, Dir::Left);
    let right = frame(gray, b, Dir::Right);
    if [top, bottom, left, right].iter().all(Option::is_none) {
        return None;
    }
    let panel = [left.unwrap_or(0), top.unwrap_or(0), right.unwrap_or(w), bottom.unwrap_or(h)];
    let page = (w as u64) * (h as u64);
    (area(panel) * 100 < page * 92).then_some(panel)
}

#[derive(Clone, Copy, PartialEq)]
enum Dir {
    Up,
    Down,
    Left,
    Right,
}

/// The nearest frame line beyond side `dir` of bubble `b`; returns the
/// coordinate of its far edge (so the panel includes its frame).
fn frame(gray: &GrayImage, b: Rect, dir: Dir) -> Option<u32> {
    let (w, h) = gray.dimensions();
    let horizontal = matches!(dir, Dir::Up | Dir::Down); // the line we look for
    let (len, depth) = if horizontal { (w, h) } else { (h, w) };
    // The bubble's side the line must run across.
    let span = if horizontal { (b[0], b[2]) } else { (b[1], b[3]) };
    let extent = span.1 - span.0;
    let min_run = (len / 4).max(extent * 8 / 5).min(len * 9 / 10);
    let max_thick = ((w.min(h) as f32) * 0.012).round().max(3.0) as u32;
    let ink = |along: u32, at: u32| {
        let p = if horizontal { gray.get_pixel(along, at) } else { gray.get_pixel(at, along) };
        p.0[0] < INK
    };
    // Is line `at` a frame across the span: long dark runs covering most of
    // it? Returns the longest such run (0: not a line).
    let is_line = |at: u32| -> u32 {
        // Dark runs (a one-pixel break allowed: JPEG, a crossing stroke's halo).
        let mut covered = 0u32;
        let mut longest = 0u32;
        let mut close = |s0: u32, e0: u32| {
            if e0 - s0 >= min_run {
                covered += e0.min(span.1).saturating_sub(s0.max(span.0));
                longest = longest.max(e0 - s0);
            }
        };
        let mut run: Option<(u32, u32)> = None; // (start, last dark)
        for i in 0..len {
            if !ink(i, at) {
                continue;
            }
            run = match run {
                Some((s0, last)) if i - last <= 2 => Some((s0, i)),
                Some((s0, last)) => {
                    close(s0, last + 1);
                    Some((i, i))
                }
                None => Some((i, i)),
            };
        }
        if let Some((s0, last)) = run {
            close(s0, last + 1);
        }
        if covered * 10 >= extent.max(1) * 6 { longest } else { 0 }
    };
    let steps: Box<dyn Iterator<Item = u32>> = match dir {
        Dir::Up => Box::new((0..b[1]).rev()),
        Dir::Left => Box::new((0..b[0]).rev()),
        Dir::Down => Box::new(b[3]..depth),
        Dir::Right => Box::new(b[2]..depth),
    };
    let toward_edge = matches!(dir, Dir::Up | Dir::Left);
    // Consecutive line rows: (position, longest run).
    let mut band: Vec<(u32, u32)> = Vec::new();
    for at in steps {
        let run = is_line(at);
        if run > 0 {
            band.push((at, run));
            continue;
        }
        if band.is_empty() {
            continue;
        }
        // A frame is thin. A thick band is a dark area (black clothes, a
        // night sky); a frame running along one still stands out as the
        // band's longest rows: those must be thin.
        let best = band.iter().map(|b| b.1).max().unwrap_or(0);
        let core: Vec<u32> = band.iter().filter(|b| b.1 * 100 >= best * 85).map(|b| b.0).collect();
        band.clear();
        let (lo, hi) = (*core.iter().min().unwrap(), *core.iter().max().unwrap());
        if hi - lo < max_thick {
            return Some(if toward_edge { lo } else { hi + 1 });
        }
    }
    None
}

fn area(r: Rect) -> u64 {
    (r[2].saturating_sub(r[0]) as u64) * (r[3].saturating_sub(r[1]) as u64)
}





/// The card picture: the bubble's panel as a JPEG, at most `max_side` pixels.
pub fn panel_jpeg(img: &DynamicImage, bubble: [f32; 4], max_side: u32) -> anyhow::Result<Vec<u8>> {
    let [x0, y0, x1, y1] = find_panel(img, bubble);
    let pad = 4;
    let (x0, y0) = (x0.saturating_sub(pad), y0.saturating_sub(pad));
    let (x1, y1) = ((x1 + pad).min(img.width()), (y1 + pad).min(img.height()));
    let mut crop = img.crop_imm(x0, y0, (x1 - x0).max(1), (y1 - y0).max(1));
    if crop.width() > max_side || crop.height() > max_side {
        crop = crop.resize(max_side, max_side, image::imageops::FilterType::Triangle);
    }
    let mut buf = std::io::Cursor::new(Vec::new());
    let enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut buf, 82);
    crop.to_rgb8().write_with_encoder(enc)?;
    Ok(buf.into_inner())
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{GrayImage, Luma};

    /// A white page with framed panels (black border, gray art inside).
    fn page(w: u32, h: u32, panels: &[Rect]) -> DynamicImage {
        let mut g = GrayImage::from_pixel(w, h, Luma([255]));
        for p in panels {
            for y in p[1]..p[3] {
                for x in p[0]..p[2] {
                    let border = x < p[0] + 3 || x + 3 >= p[2] || y < p[1] + 3 || y + 3 >= p[3];
                    // Art with white areas (sky) inside: must not count as gutter.
                    let art = if (y / 40) % 2 == 0 { 255 } else { 120 };
                    g.put_pixel(x, y, Luma([if border { 0 } else { art }]));
                }
            }
        }
        DynamicImage::ImageLuma8(g)
    }

    fn near(a: Rect, b: Rect) -> bool {
        a.iter().zip(b).all(|(x, y)| x.abs_diff(y) <= 3)
    }

    #[test]
    fn finds_the_panel_in_a_grid() {
        // Two tiers; the lower one split in two.
        let panels = [[40, 40, 760, 500], [40, 530, 390, 1100], [420, 530, 760, 1100]];
        let img = page(800, 1140, &panels);
        assert!(near(find_panel(&img, [460., 700., 560., 820.]), panels[2]));
        assert!(near(find_panel(&img, [100., 100., 200., 300.]), panels[0]));
    }

    #[test]
    fn a_bubble_over_a_gutter_takes_both_panels() {
        let panels = [[40, 40, 390, 600], [420, 40, 760, 600]];
        let img = page(800, 640, &panels);
        let got = find_panel(&img, [350., 200., 460., 320.]);
        assert!(near(got, [40, 40, 760, 600]), "{got:?}");
    }

    #[test]
    fn panels_sharing_one_frame_line() {
        // No gutter: one black line between the tiers, and a solid black
        // shape (thicker than a line) inside the lower panel.
        let mut g = GrayImage::from_pixel(800, 1100, Luma([200]));
        for x in 0..800 {
            for y in 600..604 {
                g.put_pixel(x, y, Luma([0]));
            }
            if (300..500).contains(&x) {
                for y in 800..900 {
                    g.put_pixel(x, y, Luma([0]));
                }
            }
        }
        let img = DynamicImage::ImageLuma8(g);
        // Below the line, under the black shape: the lower tier (to the page bottom).
        let got = find_panel(&img, [320., 950., 480., 1000.]);
        assert!(near(got, [0, 600, 800, 1100]) || (got[1] >= 598 && got[1] <= 606 && got[3] == 1100), "{got:?}");
        // Above the line: the upper tier.
        let got = find_panel(&img, [300., 300., 500., 400.]);
        assert!(got[1] == 0 && got[3] >= 600 && got[3] <= 606, "{got:?}");
    }

    #[test]
    fn no_gutters_means_the_whole_page() {
        let img = page(600, 800, &[[0, 0, 600, 800]]);
        assert_eq!(find_panel(&img, [100., 100., 200., 200.]), [0, 0, 600, 800]);
    }

    #[test]
    fn large_images_map_back_to_original_pixels() {
        let panels = [[80, 80, 1520, 1000], [80, 1060, 1520, 2200]];
        let img = page(1600, 2280, &panels);
        let got = find_panel(&img, [400., 1300., 600., 1500.]);
        assert!(near(got, panels[1]) || got.iter().zip(panels[1]).all(|(x, y)| x.abs_diff(y) <= 6), "{got:?}");
    }
}
