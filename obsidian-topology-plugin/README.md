# Vault Topology — Obsidian Plugin

Generate rich topological data from your Obsidian vault's file paths, folder hierarchy, and link graph. Export as **JSON, YAML, CSV, or Markdown** for use in external tools, graph databases, or custom visualizations.

---

## Features

- **Full graph construction** — nodes for every file and folder, edges for parent-child, link, backlink, and tag-sibling relationships
- **4 export formats** — JSON (machine-readable), YAML, CSV (for spreadsheets/pandas), Markdown (human-readable report)
- **Cluster detection** — finds connected components in your link graph via BFS
- **Hub node analysis** — identifies your most-connected notes
- **Orphan detection** — flags notes with no incoming or outgoing links
- **Tag-sibling edges** — optionally connects notes sharing the same tags
- **Sidebar preview** — live topology dashboard in a dedicated panel
- **Configurable** — exclude folders, set max depth, toggle features

---

## Installation

### Manual (Development)

```bash
# 1. Clone into your vault's plugin folder
cd /path/to/vault/.obsidian/plugins/
git clone https://github.com/your-username/obsidian-vault-topology

# 2. Install dependencies and build
cd obsidian-vault-topology
npm install
npm run build

# 3. Enable in Obsidian → Settings → Community Plugins
```

### BRAT (Beta)
Add `your-username/obsidian-vault-topology` via the BRAT plugin manager.

---

## Usage

### Commands
| Command | Action |
|---------|--------|
| `Generate Topology` | Build and export the full graph |
| `Open Topology Preview` | Open the sidebar dashboard |

### Ribbon Button
Click the **git-fork** icon in the left ribbon to generate immediately.

---

## Output Schema

### JSON Format

```json
{
  "generatedAt": "2024-01-15T10:30:00.000Z",
  "vaultName": "My Vault",
  "nodes": [
    {
      "id": "folder/note.md",
      "label": "note",
      "type": "file",
      "path": "folder/note.md",
      "depth": 2,
      "parent": "folder",
      "children": [],
      "links": ["other/note.md"],
      "backlinks": ["index.md"],
      "tags": ["#project", "#active"],
      "wordCount": 342,
      "createdAt": 1705315200000,
      "modifiedAt": 1705401600000
    }
  ],
  "edges": [
    {
      "source": "index.md",
      "target": "folder/note.md",
      "type": "link",
      "weight": 1
    }
  ],
  "metadata": {
    "totalFiles": 127,
    "totalFolders": 18,
    "totalLinks": 443,
    "maxDepth": 5,
    "orphanCount": 12,
    "hubNodes": ["index.md", "MOC.md"],
    "clusters": [["index.md", "note.md"], ["standalone.md"]]
  }
}
```

### Edge Types

| Type | Description |
|------|-------------|
| `parent-child` | Folder → file/subfolder containment |
| `link` | Outgoing wikilink or markdown link |
| `backlink` | Reverse of a link edge |
| `tag-sibling` | Notes sharing the same tag (optional) |

---

## Settings

| Setting | Default | Description |
|---------|---------|-------------|
| Output Format | `json` | `json`, `yaml`, `csv`, `markdown` |
| Output Folder | `topology/` | Where to save files |
| Include Orphans | `true` | Include unlinked notes |
| Tag-Sibling Edges | `true` | Edge between same-tag notes |
| Exclude Folders | `.obsidian` | Skip these paths |
| Max Depth | `99` | Folder traversal depth limit |

---

## Use Cases

### Knowledge Graph Analysis
Load the JSON into **NetworkX** (Python) or **Gephi** for advanced graph metrics:
```python
import json, networkx as nx

with open("topology.json") as f:
    data = json.load(f)

G = nx.DiGraph()
for node in data["nodes"]:
    G.add_node(node["id"], **node)
for edge in data["edges"]:
    G.add_edge(edge["source"], edge["target"], type=edge["type"])

print(nx.pagerank(G))  # Find your most important notes
```

### Obsidian Graph Database
Import edges into **Neo4j** or **ArangoDB** for Cypher/AQL queries.

### Spaced Repetition & Review
Use orphan detection to find notes needing integration into your knowledge graph.

### CSV → Spreadsheet
Open the CSV export in Excel or Google Sheets to sort/filter by link count, depth, or word count.

---

## Development

```bash
npm run dev     # Watch mode with source maps
npm run build   # Production bundle
```

The plugin uses Obsidian's `metadataCache` for fast, non-destructive link resolution — no file reads required for link traversal.

---

## License

MIT
