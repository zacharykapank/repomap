mod cluster;
mod discovery;
mod graph;
mod metrics;
mod output;
mod parser;
mod resolve;

use std::path::PathBuf;
use std::time::Instant;

use anyhow::Result;
use clap::Parser as ClapParser;

#[derive(ClapParser)]
#[command(
    name = "repomap",
    about = "Map any codebase into an interactive architecture diagram"
)]
struct Cli {
    /// Path to the repository to analyze
    #[arg(default_value = ".")]
    path: PathBuf,

    /// Root directory to analyze (relative to repo root)
    #[arg(long)]
    root: Option<String>,

    /// Minimum connections to include a file
    #[arg(long, default_value_t = 0)]
    min_connections: usize,

    /// Exclude patterns (glob)
    #[arg(long)]
    exclude: Vec<String>,

    /// Show progress to stderr
    #[arg(short, long)]
    verbose: bool,

    /// Output progress as JSON lines to stderr (for API integration)
    #[arg(long)]
    progress_json: bool,
}

fn main() -> Result<()> {
    let cli = Cli::parse();
    let start = Instant::now();

    let repo_path = cli.path.canonicalize().unwrap_or(cli.path.clone());

    // Stage 1: File Discovery
    if cli.verbose {
        eprintln!("Discovering files...");
    }
    if cli.progress_json {
        eprintln!(r#"{{"stage":"discovering","message":"Discovering source files..."}}"#);
    }

    let root_path = if let Some(ref root) = cli.root {
        repo_path.join(root)
    } else {
        repo_path.clone()
    };

    let files = discovery::discover_files(&root_path, &cli.exclude)?;

    if cli.verbose {
        eprintln!("Found {} source files", files.len());
    }
    if cli.progress_json {
        eprintln!(
            r#"{{"stage":"parsing","message":"Parsing {} files...","totalFiles":{}}}"#,
            files.len(),
            files.len()
        );
    }

    // Stage 2: Parse imports/exports
    let analyses = parser::parse_files(&files, &root_path, cli.verbose, cli.progress_json)?;

    if cli.verbose {
        eprintln!("Parsed {} files", analyses.len());
    }
    if cli.progress_json {
        eprintln!(r#"{{"stage":"building","message":"Building dependency graph..."}}"#);
    }

    // Stage 3: Resolve imports and build graph
    let repo_graph = graph::build_graph(&analyses, &root_path)?;

    if cli.progress_json {
        eprintln!(r#"{{"stage":"clustering","message":"Detecting module clusters..."}}"#);
    }

    // Stage 4: Cluster detection
    let clusters = cluster::detect_clusters(&repo_graph);

    // Stage 5: Compute metrics
    let node_metrics = metrics::compute_metrics(&repo_graph);

    // Stage 6: Serialize output
    let graph_data = output::build_output(
        &repo_graph,
        &clusters,
        &node_metrics,
        &analyses,
        &repo_path,
        cli.min_connections,
    )?;

    if cli.progress_json {
        let elapsed = start.elapsed();
        eprintln!(
            r#"{{"stage":"complete","message":"Analysis complete in {:.1}s","totalFiles":{}}}"#,
            elapsed.as_secs_f64(),
            files.len()
        );
    }

    let json = serde_json::to_string_pretty(&graph_data)?;
    println!("{json}");

    if cli.verbose {
        let elapsed = start.elapsed();
        eprintln!("Done in {:.2}s", elapsed.as_secs_f64());
    }

    Ok(())
}
