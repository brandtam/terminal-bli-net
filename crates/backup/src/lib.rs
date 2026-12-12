//! Forgiving base64 for Terminal HD. Only a chunk crosses the wasm boundary.
use base64::{Engine, engine::general_purpose::STANDARD};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn encode(bytes: &[u8]) -> String {
    STANDARD.encode(bytes)
}

// Receives ASCII directly via TextEncoder.encodeInto. Non-ASCII input is invalid.
#[wasm_bindgen]
pub struct Validator {
    input: Vec<u8>,
    digits: usize,
    padding: usize,
}

#[wasm_bindgen]
impl Validator {
    #[wasm_bindgen(constructor)]
    pub fn new(capacity: usize) -> Self {
        Self {
            input: vec![0; capacity],
            digits: 0,
            padding: 0,
        }
    }

    pub fn ptr(&mut self) -> *mut u8 {
        self.input.as_mut_ptr()
    }

    pub fn validate(&mut self, length: usize) -> bool {
        let bytes = &self.input[..length];
        #[cfg(target_arch = "wasm32")]
        let bytes = if self.padding == 0 {
            // Engines without SIMD reject this module at instantiation.
            let count = unsafe { alphabet_prefix(bytes) };
            self.digits += count;
            &bytes[count..]
        } else {
            bytes
        };
        for &byte in bytes {
            match byte {
                b' ' | b'\t' | b'\n' | b'\r' | 12 => continue,
                b'=' if self.padding < 2 => self.padding += 1,
                b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'+' | b'/' if self.padding == 0 => {
                    self.digits += 1
                }
                _ => return false,
            }
        }
        true
    }

    pub fn finish(&self) -> Option<usize> {
        let tail = self.digits % 4;
        if tail == 1 || (self.padding != 0 && tail + self.padding != 4) {
            return None;
        }
        Some(self.digits / 4 * 3 + tail.saturating_sub(1))
    }
}

#[cfg(target_arch = "wasm32")]
#[target_feature(enable = "simd128")]
unsafe fn alphabet_prefix(bytes: &[u8]) -> usize {
    use core::arch::wasm32::*;
    for (i, block) in bytes.as_chunks::<16>().0.iter().enumerate() {
        // SAFETY: chunks_exact guarantees 16 readable bytes. Loads may be unaligned.
        let x = unsafe { v128_load(block.as_ptr().cast()) };
        let lower = v128_or(x, u8x16_splat(32));
        let letters = u8x16_le(u8x16_sub(lower, u8x16_splat(b'a')), u8x16_splat(25));
        let digits = u8x16_le(u8x16_sub(x, u8x16_splat(b'0')), u8x16_splat(9));
        let symbols = u8x16_eq(v128_or(x, u8x16_splat(4)), u8x16_splat(b'/'));
        if !u8x16_all_true(v128_or(letters, v128_or(digits, symbols))) {
            return i * 16;
        }
    }
    bytes.len() / 16 * 16
}

#[cfg(test)]
mod tests {
    use super::*;

    fn length(input: &[u8], split: usize) -> Option<usize> {
        let mut validator = Validator::new(input.len());
        for chunk in [&input[..split], &input[split..]] {
            validator.input[..chunk.len()].copy_from_slice(chunk);
            if !validator.validate(chunk.len()) {
                return None;
            }
        }
        validator.finish()
    }

    #[test]
    fn forgiving_across_boundaries() {
        for (s, expected) in [
            ("", Some(0)),
            ("Z h\t=\x0c=", Some(1)),
            ("Zh", Some(1)),
            ("Zm9=", Some(2)),
            ("Zm9", Some(2)),
            ("Zm9v", Some(3)),
            ("Zm9vYg==", Some(4)),
            ("A", None),
            ("=", None),
            ("A===", None),
            ("AA=", None),
            ("AAAA=", None),
            ("AA=A", None),
            ("AA===", None),
            ("AA\x0b", None),
            ("AAé", None),
            ("-_", None),
        ] {
            for split in 0..=s.len() {
                assert_eq!(
                    length(s.as_bytes(), split),
                    expected,
                    "{s:?} split at {split}"
                );
            }
        }
    }
}
