const UTF8_BOM: [u8; 3] = [0xEF, 0xBB, 0xBF];
const UTF16_LE_BOM: [u8; 2] = [0xFF, 0xFE];
const UTF16_BE_BOM: [u8; 2] = [0xFE, 0xFF];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TextEncoding {
    Utf8,
    Utf8Bom,
    Utf16Le,
    Utf16Be,
}

#[derive(Debug, Clone)]
pub struct DecodedText {
    pub text: String,
    pub encoding: TextEncoding,
}

pub fn decode_text(bytes: &[u8]) -> Result<DecodedText, String> {
    if let Some(rest) = bytes.strip_prefix(&UTF8_BOM) {
        return decode_utf8(rest, TextEncoding::Utf8Bom);
    }
    if let Some(rest) = bytes.strip_prefix(&UTF16_LE_BOM) {
        return decode_utf16(rest, TextEncoding::Utf16Le, u16::from_le_bytes);
    }
    if let Some(rest) = bytes.strip_prefix(&UTF16_BE_BOM) {
        return decode_utf16(rest, TextEncoding::Utf16Be, u16::from_be_bytes);
    }
    decode_utf8(bytes, TextEncoding::Utf8)
}

pub fn encode_text(text: &str, encoding: TextEncoding) -> Vec<u8> {
    match encoding {
        TextEncoding::Utf8 => text.as_bytes().to_vec(),
        TextEncoding::Utf8Bom => {
            let mut out = UTF8_BOM.to_vec();
            out.extend_from_slice(text.as_bytes());
            out
        }
        TextEncoding::Utf16Le => {
            let mut out = UTF16_LE_BOM.to_vec();
            out.extend(text.encode_utf16().flat_map(u16::to_le_bytes));
            out
        }
        TextEncoding::Utf16Be => {
            let mut out = UTF16_BE_BOM.to_vec();
            out.extend(text.encode_utf16().flat_map(u16::to_be_bytes));
            out
        }
    }
}

fn decode_utf8(bytes: &[u8], encoding: TextEncoding) -> Result<DecodedText, String> {
    let text = std::str::from_utf8(bytes)
        .map_err(|_| "o arquivo não está em UTF-8 nem UTF-16".to_string())?
        .to_string();
    Ok(DecodedText { text, encoding })
}

fn decode_utf16(
    bytes: &[u8],
    encoding: TextEncoding,
    to_unit: fn([u8; 2]) -> u16,
) -> Result<DecodedText, String> {
    if !bytes.len().is_multiple_of(2) {
        return Err("arquivo UTF-16 com tamanho inválido".to_string());
    }
    let units: Vec<u16> = bytes
        .chunks_exact(2)
        .map(|pair| to_unit([pair[0], pair[1]]))
        .collect();
    let text = String::from_utf16(&units).map_err(|_| "arquivo UTF-16 inválido".to_string())?;
    Ok(DecodedText { text, encoding })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_every_supported_encoding() {
        let sample = "[S]\r\nKey=Ação\r\n";
        for encoding in [
            TextEncoding::Utf8,
            TextEncoding::Utf8Bom,
            TextEncoding::Utf16Le,
            TextEncoding::Utf16Be,
        ] {
            let decoded = decode_text(&encode_text(sample, encoding)).unwrap();
            assert_eq!(decoded.encoding, encoding);
            assert_eq!(decoded.text, sample);
        }
    }

    #[test]
    fn rejects_non_utf8_without_bom() {
        assert!(decode_text(&[0x41, 0xE7, 0x41]).is_err());
    }
}
