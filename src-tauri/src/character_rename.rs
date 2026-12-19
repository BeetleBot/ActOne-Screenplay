use regex::Regex;
use serde::Serialize;

#[derive(Debug, PartialEq, Serialize)]
pub struct SegmentMatch {
    segment: usize,
    from: usize,
    to: usize,
}

fn find_matches(name: &str, segments: &[String]) -> Result<Vec<SegmentMatch>, String> {
    let pattern = name
        .split_whitespace()
        .map(regex::escape)
        .collect::<Vec<_>>()
        .join(r"\s+");
    if pattern.is_empty() {
        return Ok(Vec::new());
    }
    let matcher = Regex::new(&format!("(?i){pattern}")).map_err(|error| error.to_string())?;
    let word = Regex::new(r"[\p{L}\p{M}\p{N}]").map_err(|error| error.to_string())?;
    let is_word = |character: char| word.is_match(character.encode_utf8(&mut [0; 4]));
    let mut matches = Vec::new();
    for (segment, text) in segments.iter().enumerate() {
        let mut previous_byte = 0;
        let mut previous_utf16 = 0;
        for found in matcher.find_iter(text) {
            if text[..found.start()]
                .chars()
                .next_back()
                .is_some_and(is_word)
                || text[found.end()..].chars().next().is_some_and(is_word)
            {
                continue;
            }
            // CodeMirror positions use UTF-16, not Rust byte offsets.
            let from = previous_utf16 + text[previous_byte..found.start()].encode_utf16().count();
            let to = from + found.as_str().encode_utf16().count();
            matches.push(SegmentMatch { segment, from, to });
            previous_byte = found.end();
            previous_utf16 = to;
        }
    }
    Ok(matches)
}

#[tauri::command]
pub async fn find_character_rename_matches(
    name: String,
    segments: Vec<String>,
) -> Result<Vec<SegmentMatch>, String> {
    tauri::async_runtime::spawn_blocking(move || find_matches(&name, &segments))
        .await
        .map_err(|error| error.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_whole_names_and_utf16_coordinates() {
        let matches = find_matches(
            "Arun",
            &["😀 Arun’s ARUN arun RARUN Arunima".into(), "arun".into()],
        )
        .unwrap();
        assert_eq!(
            matches,
            vec![
                SegmentMatch {
                    segment: 0,
                    from: 3,
                    to: 7
                },
                SegmentMatch {
                    segment: 0,
                    from: 10,
                    to: 14
                },
                SegmentMatch {
                    segment: 0,
                    from: 15,
                    to: 19
                },
                SegmentMatch {
                    segment: 1,
                    from: 0,
                    to: 4
                },
            ]
        );
    }

    #[test]
    fn matches_multiword_and_literal_punctuation() {
        let matches = find_matches("Dr. Ram", &["DR.  RAM, DrX Ram, Dr. Rams".into()]).unwrap();
        assert_eq!(
            matches,
            vec![SegmentMatch {
                segment: 0,
                from: 0,
                to: 8
            }]
        );
    }
}
