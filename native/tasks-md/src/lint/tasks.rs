use super::{syntax, Report};

#[derive(Default)]
pub struct Task {
    start: usize,
    offset: usize,
    id: Option<String>,
    id_line: Option<usize>,
    blockers: Option<String>,
    blocker_line: Option<usize>,
    continue_id: bool,
}

// Keep the parser's raw-line offsets and last value for repeated fields.
pub fn parse(text: &str) -> Vec<Task> {
    let mut tasks = vec![];
    let mut current = None;
    let mut section = false;
    for (i, line) in text.split('\n').enumerate() {
        if syntax::priority(line).is_some() {
            section = true;
            current = None;
        } else if section && syntax::task(line) {
            tasks.push(Task {
                start: i + 1,
                ..Task::default()
            });
            current = tasks.last_mut();
        } else if let Some(t) = &mut current {
            if !re!(r"^\s{2}").is_match(line) {
                if !line.is_empty()
                    && !line.starts_with(char::is_whitespace)
                    && !line.starts_with("##")
                {
                    current = None;
                }
                continue;
            }
            t.offset += 1;
            if re!(r"^\s+-\s+\*\*ID\*\*:").is_match(line) {
                t.id_line.get_or_insert(t.start + t.offset);
            }
            if re!(r"^\s+-\s+\*\*Blocked by\*\*:").is_match(line) {
                t.blocker_line.get_or_insert(t.start + t.offset);
            }
            if let Some(m) = re!(r"^\s+-\s+\*\*(.+?)\*\*:\s*([^\r]+)$").captures(line) {
                let key = m[1].split_whitespace().collect::<String>().to_lowercase();
                if key == "id" {
                    t.continue_id = t.id.is_none() || t.continue_id;
                    t.id = Some(m[2].to_owned());
                } else {
                    t.continue_id = false;
                    if key == "blockedby" {
                        t.blockers = Some(m[2].to_owned());
                    }
                }
            } else if t.continue_id {
                if let Some(m) = re!(r"^\s{4,}([^\r]+)$").captures(line) {
                    let id = t.id.as_mut().unwrap();
                    id.push('\n');
                    id.push_str(&m[1]);
                }
            }
        }
    }
    tasks
}

impl Report {
    pub fn index(&mut self, file: &str, text: &str) {
        for t in parse(text) {
            if let Some(id) = t.id {
                let n = t.id_line.unwrap_or(t.start);
                if !re!(r"^[a-z0-9]+(-[a-z0-9]+)*$").is_match(&id) {
                    self.error(
                        file,
                        n,
                        format!(
                            "ID '{id}' must be kebab-case (lowercase letters, numbers, hyphens)"
                        ),
                    );
                }
                if let Some((path, first)) = self.ids.get(&id) {
                    let location = if file == path {
                        format!("first defined at line {first}")
                    } else {
                        format!("also defined in {path}:{first}")
                    };
                    self.error(file, n, format!("duplicate ID '{id}' ({location}); rename one or merge the two task blocks"));
                } else {
                    self.ids.insert(id, (file.to_owned(), n));
                }
            }
            if let Some(refs) = t.blockers {
                for id in refs.split(',') {
                    self.blockers.push((
                        id.replace('`', "").trim().to_owned(),
                        file.to_owned(),
                        t.blocker_line.unwrap_or(t.start),
                    ));
                }
            }
        }
    }
}
