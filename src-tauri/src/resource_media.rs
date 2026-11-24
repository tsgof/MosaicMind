// Lightweight container/signature checks; the WebView decides codec compatibility.
// Unknown/mismatched files never reach the inline media command.
fn mp3_frame(bytes: &[u8]) -> bool {
    let offset = if bytes.starts_with(b"ID3") {
        let Some(header) = bytes.get(..10) else { return false; };
        if !(2..=4).contains(&header[3]) || header[6..10].iter().any(|byte| byte & 0x80 != 0) { return false; }
        let size = header[6..10].iter().fold(0usize, |value, byte| (value << 7) | usize::from(*byte));
        10 + size + if header[3] == 4 && header[5] & 0x10 != 0 { 10 } else { 0 }
    } else { 0 };
    let Some(frame) = bytes.get(offset..offset + 4) else { return false; };
    frame[0] == 0xff && frame[1] & 0xe0 == 0xe0 && frame[1] & 0x18 != 0x08
        && frame[1] & 0x06 == 0x02 && !matches!(frame[2] >> 4, 0 | 15) && frame[2] & 0x0c != 0x0c
}

fn mp4_header(bytes: &[u8]) -> bool {
    let Some(header) = bytes.get(..16) else { return false; };
    let size = u32::from_be_bytes([header[0], header[1], header[2], header[3]]) as usize;
    &header[4..8] == b"ftyp" && (16..bytes.len()).contains(&size) && (size - 16) % 4 == 0
        && std::iter::once(&header[8..12]).chain(bytes[16..size].chunks_exact(4)).any(|brand| {
            matches!(brand, b"isom" | b"iso2" | b"iso4" | b"iso5" | b"iso6" | b"mp41" | b"mp42" | b"avc1")
        })
}

pub(super) fn inspect_media(bytes: &[u8], extension: &str) -> Option<&'static str> {
    match extension {
        "mp3" if mp3_frame(bytes) => Some("audio/mpeg"),
        "wav" if bytes.len() >= 44 && bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WAVE") => Some("audio/wav"),
        "mp4" if mp4_header(bytes) => Some("video/mp4"),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_container_headers_and_extension() {
        let mut wav = [0; 48];
        wav[..4].copy_from_slice(b"RIFF");
        wav[8..12].copy_from_slice(b"WAVE");
        let mp3 = b"ID3\x04\0\0\0\0\0\0\xff\xfb\x90\x64";
        let mp4 = b"\0\0\0\x14ftypisom\0\0\0\0mp42\0\0\0\x08free";
        for (bytes, ext, mime) in [(&wav[..], "wav", "audio/wav"), (&mp3[..], "mp3", "audio/mpeg"), (&mp4[..], "mp4", "video/mp4")] {
            assert_eq!(inspect_media(bytes, ext), Some(mime));
            assert_eq!(inspect_media(bytes, "html"), None);
            assert_eq!(inspect_media(b"<script>alert(1)</script>", ext), None);
            assert_eq!(inspect_media(&bytes[..10], ext), None);
        }
    }
}
