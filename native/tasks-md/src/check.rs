//! Check that a task issue body fills the five pre-registration fields.
//!
//! Two body shapes count:
//! - Issue Form sections: a `### Hypothesis` heading, then the value until the
//!   next heading. GitHub writes `_No response_` for an empty field.
//! - Bullet lines: `- **Hypothesis**: value` or `- **Hypothesis:** value`.

/// The fields every task issue must fill, in report order.
pub const FIELDS: [&str; 5] = ["Hypothesis", "Measurement", "Success", "Pivot", "Anchor"];

/// What GitHub writes in an Issue Form section the author left empty.
const NO_RESPONSE: &str = "_No response_";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Problem {
    Missing(&'static str),
    Blank(&'static str),
}

impl std::fmt::Display for Problem {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Problem::Missing(name) => write!(f, "missing: {name}"),
            Problem::Blank(name) => write!(f, "blank: {name}"),
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum State {
    Absent,
    Blank,
    Filled,
}

fn field_index(name: &str) -> Option<usize> {
    let name = name.trim().trim_end_matches(':').trim();
    FIELDS.iter().position(|f| f.eq_ignore_ascii_case(name))
}

fn is_blank(value: &str) -> bool {
    let value = value.trim();
    value.is_empty() || value == NO_RESPONSE
}

/// `### Name` (any heading level) -> Some(Name). Lines inside code fences are
/// never headings; the caller tracks fences.
fn heading(line: &str) -> Option<&str> {
    let trimmed = line.trim_start();
    let hashes = trimmed.len() - trimmed.trim_start_matches('#').len();
    if !(1..=6).contains(&hashes) {
        return None;
    }
    let rest = &trimmed[hashes..];
    if rest.is_empty() || rest.starts_with(char::is_whitespace) {
        Some(rest.trim())
    } else {
        None
    }
}

/// `- **Name**: value` or `- **Name:** value` -> Some((Name, value)).
fn bullet(line: &str) -> Option<(&str, &str)> {
    let rest = line.trim_start();
    let rest = rest.strip_prefix('-').or_else(|| rest.strip_prefix('*'))?;
    let rest = rest.trim_start().strip_prefix("**")?;
    let end = rest.find("**")?;
    let name = &rest[..end];
    let after = &rest[end + 2..];
    let value = after.strip_prefix(':').unwrap_or(after);
    if !name.trim_end().ends_with(':') && !after.starts_with(':') {
        return None;
    }
    Some((name, value))
}

fn is_fence(line: &str) -> bool {
    let t = line.trim_start();
    t.starts_with("```") || t.starts_with("~~~")
}

/// Every problem in `body`, in field order. Empty means the body is complete.
pub fn check(body: &str) -> Vec<Problem> {
    let mut state = [State::Absent; FIELDS.len()];
    let mut mark = |i: usize, value: &str| {
        let s = if is_blank(value) {
            State::Blank
        } else {
            State::Filled
        };
        if state[i] != State::Filled {
            state[i] = s;
        }
    };

    // Open Issue Form section: (field index, collected value).
    let mut section: Option<(usize, String)> = None;
    let mut in_fence = false;
    for line in body.lines() {
        if is_fence(line) {
            in_fence = !in_fence;
        }
        if !in_fence {
            if let Some(title) = heading(line) {
                if let Some((i, value)) = section.take() {
                    mark(i, &value);
                }
                section = field_index(title).map(|i| (i, String::new()));
                continue;
            }
        }
        if let Some((_, value)) = section.as_mut() {
            value.push_str(line);
            value.push('\n');
            continue;
        }
        if !in_fence {
            if let Some((name, value)) = bullet(line) {
                if let Some(i) = field_index(name) {
                    mark(i, value);
                }
            }
        }
    }
    if let Some((i, value)) = section.take() {
        mark(i, &value);
    }

    FIELDS
        .iter()
        .zip(state)
        .filter_map(|(name, s)| match s {
            State::Absent => Some(Problem::Missing(name)),
            State::Blank => Some(Problem::Blank(name)),
            State::Filled => None,
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn form(skip: Option<&str>, blank: Option<&str>) -> String {
        let mut out = String::new();
        for f in FIELDS {
            if Some(f) == skip {
                continue;
            }
            if Some(f) == blank {
                out.push_str(&format!("### {f}\n\n_No response_\n\n"));
            } else {
                out.push_str(&format!("### {f}\n\nvalue for {f}\n\n"));
            }
        }
        out
    }

    #[test]
    fn complete_form_passes() {
        assert!(check(&form(None, None)).is_empty());
    }

    #[test]
    fn each_field_omitted_or_no_response_fails() {
        for f in FIELDS {
            assert_eq!(check(&form(Some(f), None)), vec![Problem::Missing(f)]);
            assert_eq!(check(&form(None, Some(f))), vec![Problem::Blank(f)]);
        }
    }

    #[test]
    fn whitespace_only_value_is_blank() {
        let body = form(None, None).replace("value for Pivot", "   \t ");
        assert_eq!(check(&body), vec![Problem::Blank("Pivot")]);
    }

    #[test]
    fn empty_body_misses_every_field() {
        assert_eq!(check("").len(), FIELDS.len());
    }

    #[test]
    fn bullet_shapes_pass() {
        let body = "- **Hypothesis**: a\n- **Measurement:** b\n* **success**: c\n  - **Pivot**: d\n- **ANCHOR**: e\n";
        assert!(check(body).is_empty());
    }

    #[test]
    fn blank_bullet_fails() {
        let body = "- **Hypothesis**: a\n- **Measurement**: b\n- **Success**: c\n- **Pivot**: d\n- **Anchor**:   \n";
        assert_eq!(check(body), vec![Problem::Blank("Anchor")]);
    }

    #[test]
    fn bold_text_without_colon_is_not_a_field() {
        assert_eq!(
            check("- **Pivot** is important\n").first(),
            Some(&Problem::Missing("Hypothesis"))
        );
        assert!(check("- **Pivot** is important\n").contains(&Problem::Missing("Pivot")));
    }

    #[test]
    fn heading_in_code_fence_does_not_end_a_section() {
        let body =
            form(None, None).replace("value for Anchor", "```bash\n# a comment\n### Pivot\n```");
        assert!(check(&body).is_empty());
    }

    #[test]
    fn other_sections_end_a_field_section() {
        let body = form(None, Some("Anchor")) + "### Notes\n\nsomething\n";
        assert_eq!(check(&body), vec![Problem::Blank("Anchor")]);
    }

    #[test]
    fn problem_lines_read_plainly() {
        assert_eq!(Problem::Missing("Pivot").to_string(), "missing: Pivot");
        assert_eq!(Problem::Blank("Anchor").to_string(), "blank: Anchor");
    }
}
