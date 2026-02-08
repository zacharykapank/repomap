use std::path::{Path, PathBuf};

/// Resolve an import path to an actual file path.
/// Mimics Node.js/TypeScript resolution:
/// 1. Exact file: ./utils.ts, ./utils.js
/// 2. Add extensions: .ts, .tsx, .js, .jsx
/// 3. Index file: ./utils/index.ts, ./utils/index.js
pub fn resolve_import(source: &str, from_file: &Path, repo_root: &Path) -> Option<PathBuf> {
    // Only resolve relative imports
    if !source.starts_with('.') && !source.starts_with('/') {
        return None; // external package import
    }

    let from_dir = from_file.parent()?;
    let base = from_dir.join(source);

    // Canonicalize to resolve .. and . components
    // First try the path as-is (for exact file matches)
    if let Ok(canonical) = base.canonicalize() {
        if canonical.is_file() {
            return Some(normalize_path(&canonical, repo_root));
        }
    }

    // Try adding extensions
    let extensions = [".ts", ".tsx", ".js", ".jsx", ".mts", ".mjs"];
    for ext in &extensions {
        let candidate = PathBuf::from(format!("{}{}", base.display(), ext));
        if let Ok(canonical) = candidate.canonicalize() {
            if canonical.is_file() {
                return Some(normalize_path(&canonical, repo_root));
            }
        }
    }

    // Try index files
    let index_names = [
        "index.ts",
        "index.tsx",
        "index.js",
        "index.jsx",
        "index.mts",
        "index.mjs",
    ];

    // First resolve the base directory (which may contain ..)
    let base_dir = if let Ok(canonical) = base.canonicalize() {
        canonical
    } else {
        base.clone()
    };

    for name in &index_names {
        let candidate = base_dir.join(name);
        if candidate.is_file() {
            return Some(normalize_path(&candidate, repo_root));
        }
    }

    None
}

fn normalize_path(path: &Path, repo_root: &Path) -> PathBuf {
    // Canonicalize both paths to ensure consistent prefix stripping
    let canonical_path = path.canonicalize().unwrap_or(path.to_path_buf());
    let canonical_root = repo_root.canonicalize().unwrap_or(repo_root.to_path_buf());

    canonical_path
        .strip_prefix(&canonical_root)
        .unwrap_or(&canonical_path)
        .to_path_buf()
}
