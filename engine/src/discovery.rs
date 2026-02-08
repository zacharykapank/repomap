use std::path::{Path, PathBuf};

use anyhow::Result;
use ignore::WalkBuilder;

/// Known directory patterns to skip
const SKIP_DIRS: &[&str] = &[
    "node_modules",
    ".git",
    "dist",
    "build",
    "out",
    ".next",
    ".nuxt",
    "__pycache__",
    "vendor",
    ".turbo",
    "coverage",
    ".cache",
    "target",
];

/// Supported source file extensions
const SUPPORTED_EXTENSIONS: &[&str] = &[
    "ts", "tsx", "js", "jsx", "mjs", "cjs", "mts", "cts",
];

/// File patterns to skip
const SKIP_PATTERNS: &[&str] = &[".min.", ".bundle.", ".d.ts"];

pub fn discover_files(root: &Path, exclude_patterns: &[String]) -> Result<Vec<PathBuf>> {
    let mut files = Vec::new();

    let walker = WalkBuilder::new(root)
        .hidden(true)
        .git_ignore(true)
        .git_global(false)
        .git_exclude(false)
        .build();

    for entry in walker {
        let entry = match entry {
            Ok(e) => e,
            Err(_) => continue,
        };

        let path = entry.path();

        // Skip directories we know are not useful
        if path.is_dir() {
            if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                if SKIP_DIRS.contains(&name) {
                    continue;
                }
            }
            continue;
        }

        // Only process supported file extensions
        let ext = match path.extension().and_then(|e| e.to_str()) {
            Some(ext) => ext,
            None => continue,
        };

        if !SUPPORTED_EXTENSIONS.contains(&ext) {
            continue;
        }

        // Skip known generated file patterns
        let path_str = path.to_string_lossy();
        if SKIP_PATTERNS.iter().any(|p| path_str.contains(p)) {
            continue;
        }

        // Skip user-specified exclude patterns
        if exclude_patterns
            .iter()
            .any(|pat| glob_match(pat, &path_str))
        {
            continue;
        }

        files.push(path.to_path_buf());
    }

    files.sort();
    Ok(files)
}

fn glob_match(pattern: &str, path: &str) -> bool {
    // Simple glob matching: support * and **
    if pattern.starts_with('*') && pattern.len() > 1 {
        let suffix = &pattern[1..];
        return path.ends_with(suffix);
    }
    path.contains(pattern)
}

pub fn detect_language(path: &Path) -> Option<&'static str> {
    match path.extension()?.to_str()? {
        "ts" | "mts" | "cts" => Some("TypeScript"),
        "tsx" => Some("TypeScript"),
        "js" | "mjs" | "cjs" => Some("JavaScript"),
        "jsx" => Some("JavaScript"),
        _ => None,
    }
}
