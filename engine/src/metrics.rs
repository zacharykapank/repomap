use std::collections::HashMap;

use petgraph::graph::NodeIndex;
use petgraph::Direction;

use crate::graph::RepoGraph;

#[derive(Debug, Clone)]
pub struct NodeMetrics {
    pub in_degree: usize,
    pub out_degree: usize,
    pub betweenness: f64,
}

pub fn compute_metrics(repo_graph: &RepoGraph) -> HashMap<NodeIndex, NodeMetrics> {
    let graph = &repo_graph.graph;
    let mut metrics = HashMap::new();

    // Compute in-degree and out-degree for each node
    for idx in graph.node_indices() {
        let in_degree = graph.neighbors_directed(idx, Direction::Incoming).count();
        let out_degree = graph.neighbors_directed(idx, Direction::Outgoing).count();

        metrics.insert(
            idx,
            NodeMetrics {
                in_degree,
                out_degree,
                betweenness: 0.0,
            },
        );
    }

    // Approximate betweenness centrality using sampling for large graphs
    // For small graphs (< 500 nodes), compute exactly
    let node_count = graph.node_count();
    if node_count > 0 && node_count < 500 {
        compute_betweenness_centrality(repo_graph, &mut metrics);
    }

    metrics
}

fn compute_betweenness_centrality(
    repo_graph: &RepoGraph,
    metrics: &mut HashMap<NodeIndex, NodeMetrics>,
) {
    let graph = &repo_graph.graph;
    let nodes: Vec<NodeIndex> = graph.node_indices().collect();

    // Brandes' algorithm for betweenness centrality
    for &s in &nodes {
        let mut stack: Vec<NodeIndex> = Vec::new();
        let mut predecessors: HashMap<NodeIndex, Vec<NodeIndex>> = HashMap::new();
        let mut sigma: HashMap<NodeIndex, f64> = HashMap::new();
        let mut dist: HashMap<NodeIndex, i64> = HashMap::new();

        for &v in &nodes {
            sigma.insert(v, 0.0);
            dist.insert(v, -1);
            predecessors.insert(v, Vec::new());
        }

        sigma.insert(s, 1.0);
        dist.insert(s, 0);

        let mut queue = std::collections::VecDeque::new();
        queue.push_back(s);

        while let Some(v) = queue.pop_front() {
            stack.push(v);
            let v_dist = dist[&v];

            for w in graph.neighbors_directed(v, Direction::Outgoing) {
                if dist[&w] < 0 {
                    queue.push_back(w);
                    dist.insert(w, v_dist + 1);
                }
                if dist[&w] == v_dist + 1 {
                    let new_sigma = sigma[&w] + sigma[&v];
                    sigma.insert(w, new_sigma);
                    predecessors.get_mut(&w).unwrap().push(v);
                }
            }
        }

        let mut delta: HashMap<NodeIndex, f64> = HashMap::new();
        for &v in &nodes {
            delta.insert(v, 0.0);
        }

        while let Some(w) = stack.pop() {
            for &v in &predecessors[&w] {
                let d = (sigma[&v] / sigma[&w]) * (1.0 + delta[&w]);
                let new_delta = delta[&v] + d;
                delta.insert(v, new_delta);
            }
            if w != s {
                if let Some(m) = metrics.get_mut(&w) {
                    m.betweenness += delta[&w];
                }
            }
        }
    }

    // Normalize
    let n = nodes.len() as f64;
    if n > 2.0 {
        let norm = 1.0 / ((n - 1.0) * (n - 2.0));
        for m in metrics.values_mut() {
            m.betweenness *= norm;
        }
    }
}
