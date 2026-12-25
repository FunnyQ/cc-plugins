pub mod delegation_marker;
pub mod reminder;
mod session_start;
mod stop;

use serde::Deserialize;
use std::{
    collections::HashMap,
    fs,
    io::{self, Read},
    os::unix::fs::PermissionsExt,
    path::PathBuf,
    process::ExitCode,
};

pub type Env = HashMap<String, String>;

#[derive(Deserialize, Default)]
pub struct HookInput {
    pub agent_id: Option<String>,
    pub hook_event_name: Option<String>,
    pub stop_hook_active: Option<bool>,
    pub session_id: Option<String>,
    pub cwd: Option<String>,
    pub provider: Option<String>,
}

impl HookInput {
    pub fn cwd_or_current(&self) -> io::Result<PathBuf> {
        match self.cwd.as_deref().filter(|cwd| !cwd.is_empty()) {
            Some(cwd) => Ok(PathBuf::from(cwd)),
            None => std::env::current_dir(),
        }
    }
}

fn claude_on_path(env: &Env) -> Option<PathBuf> {
    std::env::split_paths(env.get("PATH")?)
        .map(|dir| dir.join("claude"))
        .find(|path| {
            fs::metadata(path).is_ok_and(|metadata| {
                metadata.is_file() && metadata.permissions().mode() & 0o111 != 0
            })
        })
}

pub fn parse_input(mut reader: impl Read) -> Option<HookInput> {
    let mut text = String::new();
    reader.read_to_string(&mut text).ok()?;
    serde_json::from_str(&text).ok()
}

pub fn run(session_start: bool) -> ExitCode {
    if session_start {
        let _ = self::session_start::run();
    } else {
        let _ = stop::run();
    }
    ExitCode::SUCCESS
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parsing_preserves_failure_for_each_caller() {
        for text in ["", "{broken", "null"] {
            assert!(parse_input(text.as_bytes()).is_none());
        }
        assert!(parse_input(b"{}".as_slice()).is_some());
    }

    #[test]
    fn path_requires_an_executable_regular_file() {
        let dir = tempfile::tempdir_in(env!("CARGO_MANIFEST_DIR")).unwrap();
        let env = Env::from([("PATH".into(), dir.path().to_string_lossy().into_owned())]);
        let path = dir.path().join("claude");
        assert_eq!(claude_on_path(&env), None);
        fs::create_dir(&path).unwrap();
        assert_eq!(claude_on_path(&env), None);
        fs::remove_dir(&path).unwrap();
        fs::write(&path, "#!/bin/sh\nexit 97\n").unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(0o644)).unwrap();
        assert_eq!(claude_on_path(&env), None);
        fs::set_permissions(&path, fs::Permissions::from_mode(0o755)).unwrap();
        assert_eq!(claude_on_path(&env), Some(path));
    }
}
