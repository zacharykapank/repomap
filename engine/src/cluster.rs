use std::collections::HashMap;

use petgraph::graph::NodeIndex;
use petgraph::Direction;

use crate::graph::RepoGraph;

/// Cluster assignment: maps each node index to a cluster ID
pub type ClusterMap = HashMap<NodeIndex, usize>;

/// Detect clusters using a simplified Louvain-inspired algorithm.
/// Seeds communities from directory structure, then refines based on imports.
pub fn detect_clusters(repo_graph: &RepoGraph) -> ClusterMap {
    let graph = &repo_graph.graph;
    let mut clusters = ClusterMap::new();

    if graph.node_count() == 0 {
        return clusters;
    }

    // Step 1: Seed clusters from directory structure
    // Files in the same top-level directory start in the same cluster
    let mut dir_to_cluster: HashMap<String, usize> = HashMap::new();
    let mut next_cluster_id = 0;

    for idx in graph.node_indices() {
        let node = &graph[idx];
        let dir = extract_cluster_dir(&node.path);

        let cluster_id = *dir_to_cluster.entry(dir).or_insert_with(|| {
            let id = next_cluster_id;
            next_cluster_id += 1;
            id
        });

        clusters.insert(idx, cluster_id);
    }

    // Step 2: Refine using Louvain-style optimization
    // Move nodes to the cluster of their most-connected neighbor if it improves modularity
    let mut improved = true;
    let mut iterations = 0;
    let max_iterations = 10;

    while improved && iterations < max_iterations {
        improved = false;
        iterations += 1;

        for idx in graph.node_indices() {
            let current_cluster = clusters[&idx];

            // Count edges to each neighboring cluster
            let mut cluster_connections: HashMap<usize, usize> = HashMap::new();

            for neighbor in graph.neighbors_directed(idx, Direction::Outgoing) {
                let neighbor_cluster = clusters[&neighbor];
                *cluster_connections.entry(neighbor_cluster).or_insert(0) += 1;
            }
            for neighbor in graph.neighbors_directed(idx, Direction::Incoming) {
                let neighbor_cluster = clusters[&neighbor];
                *cluster_connections.entry(neighbor_cluster).or_insert(0) += 1;
            }

            // Find the best cluster (most connections)
            if let Some((best_cluster, best_count)) =
                cluster_connections.iter().max_by_key(|(_, count)| *count)
            {
                let best_cluster = *best_cluster;
                let best_count = *best_count;
                let current_count = cluster_connections
                    .get(&current_cluster)
                    .copied()
                    .unwrap_or(0);

                // Only move if it's a significant improvement
                if best_cluster != current_cluster && best_count > current_count + 1 {
                    clusters.insert(idx, best_cluster);
                    improved = true;
                }
            }
        }
    }

    // Step 3: Renumber clusters contiguously starting from 0
    let mut remap: HashMap<usize, usize> = HashMap::new();
    let mut next_id = 0;
    for cluster_id in clusters.values_mut() {
        let new_id = *remap.entry(*cluster_id).or_insert_with(|| {
            let id = next_id;
            next_id += 1;
            id
        });
        *cluster_id = new_id;
    }

    clusters
}

/// Extract the directory prefix to use for initial clustering.
/// Uses the first 1-2 directory levels for grouping.
fn extract_cluster_dir(path: &str) -> String {
    let parts: Vec<&str> = path.split('/').collect();

    match parts.len() {
        0 | 1 => "root".to_string(),
        2 => parts[0].to_string(),
        _ => {
            // Use first two levels for grouping: e.g. "src/api" from "src/api/routes/auth.ts"
            format!("{}/{}", parts[0], parts[1])
        }
    }
}

/// Generate a human-readable label for a cluster based on its member paths
pub fn cluster_label(paths: &[String]) -> String {
    if paths.is_empty() {
        return "unknown".to_string();
    }

    // Find the most common directory prefix
    let mut dir_counts: HashMap<String, usize> = HashMap::new();
    for path in paths {
        let dir = extract_cluster_dir(path);
        *dir_counts.entry(dir).or_insert(0) += 1;
    }

    dir_counts
        .into_iter()
        .max_by_key(|(_, count)| *count)
        .map(|(dir, _)| dir)
        .unwrap_or_else(|| "unknown".to_string())
}
