//! The upload format is byte-stable, including palette order, tie breaks,
//! padding of odd scanlines and the split between stored DEFLATE blocks.
use wasm_bindgen::prelude::*;

const COLORS: [[u8; 3]; 16] = [
    [0, 0, 0],
    [170, 0, 0],
    [0, 170, 0],
    [170, 85, 0],
    [0, 0, 170],
    [170, 0, 170],
    [0, 170, 170],
    [170, 170, 170],
    [85, 85, 85],
    [255, 85, 85],
    [85, 255, 85],
    [255, 255, 85],
    [85, 85, 255],
    [255, 85, 255],
    [85, 255, 255],
    [255, 255, 255],
];
const BAYER: [i32; 16] = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

#[wasm_bindgen]
pub fn palette() -> Vec<u8> {
    COLORS.as_flattened().to_vec()
}

#[wasm_bindgen]
pub fn nearest(r: f64, g: f64, b: f64) -> u8 {
    let mut best = f64::INFINITY;
    let mut index = 0;
    for (i, &[cr, cg, cb]) in COLORS.iter().enumerate() {
        let distance =
            (r - f64::from(cr)).powi(2) + (g - f64::from(cg)).powi(2) + (b - f64::from(cb)).powi(2);
        if distance < best {
            best = distance;
            index = i as u8;
        }
    }
    index
}

#[wasm_bindgen]
pub fn dither(rgba: &[u8], width: usize) -> Vec<u8> {
    let mut out = Vec::with_capacity(rgba.len() / 4);
    for (y, row) in rgba.chunks_exact(width * 4).enumerate() {
        for (x, pixel) in row.as_chunks::<4>().0.iter().enumerate() {
            let offset = BAYER[(y % 4) * 4 + x % 4] * 4 - 32;
            let adjust = |c: u8| f64::from((i32::from(c) + offset).clamp(0, 255));
            out.push(nearest(
                adjust(pixel[0]),
                adjust(pixel[1]),
                adjust(pixel[2]),
            ));
        }
    }
    out
}

fn chunk(out: &mut Vec<u8>, kind: &[u8; 4], body: &[u8]) {
    out.extend((body.len() as u32).to_be_bytes());
    let start = out.len();
    out.extend(kind);
    out.extend(body);
    out.extend(crc32fast::hash(&out[start..]).to_be_bytes());
}

#[wasm_bindgen]
pub fn encode(indices: &[u8], width: usize) -> Vec<u8> {
    let height = indices.len() / width;
    let mut raw = Vec::with_capacity((1 + width.div_ceil(2)) * height);
    for row in indices.chunks_exact(width) {
        raw.push(0); // no filter
        for pair in row.chunks(2) {
            raw.push(pair[0] << 4 | (pair.get(1).copied().unwrap_or(0) & 15));
        }
    }
    let mut zlib = vec![0x78, 0x01];
    let blocks = raw.chunks(65535);
    let count = blocks.len();
    for (i, block) in blocks.enumerate() {
        let len = block.len() as u16;
        zlib.push(u8::from(i + 1 == count));
        zlib.extend(len.to_le_bytes());
        zlib.extend((!len).to_le_bytes());
        zlib.extend(block);
    }
    zlib.extend(adler2::adler32_slice(&raw).to_be_bytes());
    let mut png = b"\x89PNG\r\n\x1a\n".to_vec();
    let mut header = [0; 13];
    header[..4].copy_from_slice(&(width as u32).to_be_bytes());
    header[4..8].copy_from_slice(&(height as u32).to_be_bytes());
    header[8..10].copy_from_slice(&[4, 3]); // four-bit palette
    chunk(&mut png, b"IHDR", &header);
    chunk(&mut png, b"PLTE", COLORS.as_flattened());
    chunk(&mut png, b"IDAT", &zlib);
    chunk(&mut png, b"IEND", &[]);
    png
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn exact_colors_and_odd_rows() {
        for (i, [r, g, b]) in COLORS.into_iter().enumerate() {
            assert_eq!(nearest(r.into(), g.into(), b.into()), i as u8);
        }
        let png = encode(&[1, 2, 3, 4, 5, 6], 3);
        assert!(png.windows(6).any(|w| w == [0, 0x12, 0x30, 0, 0x45, 0x60]));
    }
}
