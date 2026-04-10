import {
	App,
	Plugin,
	PluginSettingTab,
	Setting,
	TFile,
	TFolder,
	TAbstractFile,
	Notice,
	Modal,
	MarkdownView,
	WorkspaceLeaf,
	ItemView,
} from "obsidian";

// ─── Types ───────────────────────────────────────────────────────────────────

interface TopologyNode {
	id: string;
	label: string;
	type: "file" | "folder";
	path: string;
	depth: number;
	parent: string | null;
	children: string[];
	links: string[];       // outgoing wikilinks / markdown links
	backlinks: string[];   // notes that link TO this node
	tags: string[];
	wordCount: number;
	createdAt: number;
	modifiedAt: number;
}

interface TopologyEdge {
	source: string;
	target: string;
	type: "parent-child" | "link" | "backlink" | "tag-sibling";
	weight: number;
}

interface TopologyGraph {
	generatedAt: string;
	vaultName: string;
	nodes: TopologyNode[];
	edges: TopologyEdge[];
	metadata: {
		totalFiles: number;
		totalFolders: number;
		totalLinks: number;
		maxDepth: number;
		orphanCount: number;
		hubNodes: string[];   // nodes with most connections
		clusters: string[][]; // connected components
	};
}

interface TopologySettings {
	outputFormat: "json" | "yaml" | "csv" | "markdown";
	includeOrphans: boolean;
	includeTagEdges: boolean;
	maxDepth: number;
	outputPath: string;
	excludeFolders: string;
	minLinkWeight: number;
}

const DEFAULT_SETTINGS: TopologySettings = {
	outputFormat: "json",
	includeOrphans: true,
	includeTagEdges: true,
	maxDepth: 99,
	outputPath: "topology/",
	excludeFolders: ".obsidian,node_modules",
	minLinkWeight: 1,
};

// ─── View ─────────────────────────────────────────────────────────────────────

const TOPOLOGY_VIEW_TYPE = "topology-preview";

class TopologyPreviewView extends ItemView {
	graph: TopologyGraph | null = null;

	getViewType() { return TOPOLOGY_VIEW_TYPE; }
	getDisplayText() { return "Topology Preview"; }
	getIcon() { return "git-fork"; }

	setGraph(graph: TopologyGraph) {
		this.graph = graph;
		this.render();
	}

	async onOpen() { this.render(); }
	async onClose() {}

	render() {
		const container = this.containerEl.children[1] as HTMLElement;
		container.empty();
		container.style.cssText = "padding:0;overflow:hidden;background:#0d1117;height:100%;";

		if (!this.graph) {
			container.createEl("div", {
				text: "No topology generated yet. Run 'Generate Topology' from the command palette.",
				attr: { style: "color:#8b949e;padding:24px;font-family:monospace;" },
			});
			return;
		}

		const g = this.graph;
		const statsHtml = `
<div style="font-family:'JetBrains Mono',monospace;color:#e6edf3;padding:16px;background:#0d1117;height:100%;overflow-y:auto;box-sizing:border-box;">
  <div style="color:#58a6ff;font-size:11px;letter-spacing:3px;margin-bottom:16px;text-transform:uppercase;">Vault Topology · ${g.vaultName}</div>
  <div style="color:#8b949e;font-size:10px;margin-bottom:24px;">Generated ${g.generatedAt}</div>

  <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:24px;">
    ${stat("Files", g.metadata.totalFiles, "#79c0ff")}
    ${stat("Folders", g.metadata.totalFolders, "#56d364")}
    ${stat("Links", g.metadata.totalLinks, "#e3b341")}
    ${stat("Max Depth", g.metadata.maxDepth, "#ff7b72")}
    ${stat("Orphans", g.metadata.orphanCount, "#f0883e")}
    ${stat("Clusters", g.metadata.clusters.length, "#d2a8ff")}
  </div>

  <div style="color:#58a6ff;font-size:10px;letter-spacing:2px;margin-bottom:8px;text-transform:uppercase;">Hub Nodes (most connected)</div>
  <div style="margin-bottom:24px;">
    ${g.metadata.hubNodes.slice(0, 10).map(id => {
      const node = g.nodes.find(n => n.id === id);
      if (!node) return "";
      const conns = node.links.length + node.backlinks.length + node.children.length;
      return `<div style="display:flex;justify-content:space-between;padding:4px 8px;margin-bottom:2px;background:#161b22;border-radius:4px;font-size:11px;">
        <span style="color:#e6edf3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:75%;">${node.label}</span>
        <span style="color:#8b949e;">${conns} conn</span>
      </div>`;
    }).join("")}
  </div>

  <div style="color:#58a6ff;font-size:10px;letter-spacing:2px;margin-bottom:8px;text-transform:uppercase;">Connected Clusters</div>
  <div style="margin-bottom:24px;">
    ${g.metadata.clusters.slice(0, 8).map((cluster, i) => `
      <div style="padding:6px 8px;margin-bottom:4px;background:#161b22;border-left:2px solid ${clusterColor(i)};border-radius:0 4px 4px 0;font-size:10px;">
        <span style="color:#8b949e;">${cluster.length} nodes · </span>
        <span style="color:#e6edf3;">${cluster.slice(0, 3).map(id => {
          const n = g.nodes.find(n => n.id === id);
          return n ? n.label : id;
        }).join(", ")}${cluster.length > 3 ? " …" : ""}</span>
      </div>`).join("")}
  </div>

  <div style="color:#58a6ff;font-size:10px;letter-spacing:2px;margin-bottom:8px;text-transform:uppercase;">All Nodes</div>
  <div>
    ${g.nodes.slice(0, 50).map(n => `
      <div style="display:grid;grid-template-columns:16px 1fr auto auto;gap:6px;align-items:center;padding:3px 6px;margin-bottom:1px;background:#0d1117;border-radius:3px;font-size:10px;">
        <span style="color:${n.type === "folder" ? "#56d364" : "#79c0ff"};">${n.type === "folder" ? "▶" : "◆"}</span>
        <span style="color:#e6edf3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${"  ".repeat(n.depth)}${n.label}</span>
        <span style="color:#8b949e;">${n.links.length}↗</span>
        <span style="color:#8b949e;">${n.backlinks.length}↙</span>
      </div>`).join("")}
    ${g.nodes.length > 50 ? `<div style="color:#8b949e;font-size:10px;padding:4px 6px;">… and ${g.nodes.length - 50} more</div>` : ""}
  </div>
</div>`;

		container.innerHTML = statsHtml;
	}
}

function stat(label: string, value: number, color: string) {
	return `<div style="background:#161b22;border-radius:6px;padding:10px 12px;border:1px solid #21262d;">
    <div style="color:${color};font-size:18px;font-weight:700;">${value}</div>
    <div style="color:#8b949e;font-size:10px;letter-spacing:1px;text-transform:uppercase;">${label}</div>
  </div>`;
}

function clusterColor(i: number) {
	const colors = ["#58a6ff","#56d364","#e3b341","#ff7b72","#d2a8ff","#f0883e","#79c0ff","#ffa657"];
	return colors[i % colors.length];
}

// ─── Plugin ───────────────────────────────────────────────────────────────────

export default class TopologyPlugin extends Plugin {
	settings: TopologySettings;

	async onload() {
		await this.loadSettings();

		this.registerView(TOPOLOGY_VIEW_TYPE, (leaf) => new TopologyPreviewView(leaf));

		this.addCommand({
			id: "generate-topology",
			name: "Generate Topology",
			callback: () => this.generateAndExport(),
		});

		this.addCommand({
			id: "open-topology-preview",
			name: "Open Topology Preview",
			callback: () => this.activateView(),
		});

		this.addRibbonIcon("git-fork", "Vault Topology", () => this.generateAndExport());
		this.addSettingTab(new TopologySettingTab(this.app, this));
	}

	onunload() {}

	// ── Core graph builder ──────────────────────────────────────────────────

	async buildTopology(): Promise<TopologyGraph> {
		const excluded = this.settings.excludeFolders
			.split(",")
			.map((s) => s.trim())
			.filter(Boolean);

		const nodes: Map<string, TopologyNode> = new Map();
		const edges: TopologyEdge[] = [];

		// 1. Walk vault file system
		const walk = (item: TAbstractFile, depth: number, parent: string | null) => {
			if (excluded.some((ex) => item.path.startsWith(ex))) return;
			if (depth > this.settings.maxDepth) return;

			if (item instanceof TFolder) {
				const node: TopologyNode = {
					id: item.path,
					label: item.name || item.path,
					type: "folder",
					path: item.path,
					depth,
					parent,
					children: [],
					links: [],
					backlinks: [],
					tags: [],
					wordCount: 0,
					createdAt: 0,
					modifiedAt: 0,
				};
				nodes.set(item.path, node);
				if (parent) {
					const parentNode = nodes.get(parent);
					if (parentNode) parentNode.children.push(item.path);
					edges.push({ source: parent, target: item.path, type: "parent-child", weight: 1 });
				}
				item.children.forEach((child) => walk(child, depth + 1, item.path));
			} else if (item instanceof TFile && item.extension === "md") {
				const stat = item.stat;
				const cache = this.app.metadataCache.getFileCache(item);
				const tags = (cache?.tags ?? []).map((t) => t.tag);
				const wc = cache?.sections
					? cache.sections.reduce((a, s) => a + (s.position.end.offset - s.position.start.offset), 0) / 5
					: 0;

				const node: TopologyNode = {
					id: item.path,
					label: item.basename,
					type: "file",
					path: item.path,
					depth,
					parent,
					children: [],
					links: [],
					backlinks: [],
					tags,
					wordCount: Math.round(wc),
					createdAt: stat.ctime,
					modifiedAt: stat.mtime,
				};
				nodes.set(item.path, node);

				if (parent) {
					const parentNode = nodes.get(parent);
					if (parentNode) parentNode.children.push(item.path);
					edges.push({ source: parent, target: item.path, type: "parent-child", weight: 1 });
				}
			}
		};

		walk(this.app.vault.getRoot(), 0, null);

		// 2. Resolve links via metadataCache
		const allFiles = this.app.vault.getMarkdownFiles();
		for (const file of allFiles) {
			const cache = this.app.metadataCache.getFileCache(file);
			if (!cache?.links) continue;

			for (const link of cache.links) {
				const resolved = this.app.metadataCache.getFirstLinkpathDest(link.link, file.path);
				if (!resolved) continue;
				const srcNode = nodes.get(file.path);
				const tgtNode = nodes.get(resolved.path);
				if (!srcNode || !tgtNode) continue;
				if (!srcNode.links.includes(resolved.path)) srcNode.links.push(resolved.path);
				if (!tgtNode.backlinks.includes(file.path)) tgtNode.backlinks.push(file.path);
				edges.push({ source: file.path, target: resolved.path, type: "link", weight: 1 });
			}
		}

		// 3. Tag-sibling edges
		if (this.settings.includeTagEdges) {
			const tagMap: Map<string, string[]> = new Map();
			for (const [id, node] of nodes) {
				for (const tag of node.tags) {
					if (!tagMap.has(tag)) tagMap.set(tag, []);
					tagMap.get(tag)!.push(id);
				}
			}
			for (const [, members] of tagMap) {
				for (let i = 0; i < members.length; i++) {
					for (let j = i + 1; j < members.length; j++) {
						edges.push({ source: members[i], target: members[j], type: "tag-sibling", weight: 0.5 });
					}
				}
			}
		}

		// 4. Metadata
		const nodeArr = Array.from(nodes.values());
		const orphans = nodeArr.filter(
			(n) => n.type === "file" && n.links.length === 0 && n.backlinks.length === 0
		);
		const hubNodes = nodeArr
			.filter((n) => n.type === "file")
			.sort((a, b) => (b.links.length + b.backlinks.length) - (a.links.length + a.backlinks.length))
			.slice(0, 10)
			.map((n) => n.id);

		const maxDepth = nodeArr.reduce((m, n) => Math.max(m, n.depth), 0);
		const clusters = this.findClusters(nodeArr, edges);

		const totalFiles = nodeArr.filter((n) => n.type === "file").length;
		const totalFolders = nodeArr.filter((n) => n.type === "folder").length;
		const totalLinks = edges.filter((e) => e.type === "link").length;

		return {
			generatedAt: new Date().toISOString(),
			vaultName: this.app.vault.getName(),
			nodes: nodeArr,
			edges,
			metadata: {
				totalFiles,
				totalFolders,
				totalLinks,
				maxDepth,
				orphanCount: orphans.length,
				hubNodes,
				clusters,
			},
		};
	}

	findClusters(nodes: TopologyNode[], edges: TopologyEdge[]): string[][] {
		const adj: Map<string, Set<string>> = new Map();
		for (const n of nodes) adj.set(n.id, new Set());
		for (const e of edges) {
			if (e.type === "link" || e.type === "backlink") {
				adj.get(e.source)?.add(e.target);
				adj.get(e.target)?.add(e.source);
			}
		}
		const visited = new Set<string>();
		const clusters: string[][] = [];
		for (const n of nodes) {
			if (n.type !== "file" || visited.has(n.id)) continue;
			const cluster: string[] = [];
			const queue = [n.id];
			while (queue.length) {
				const cur = queue.pop()!;
				if (visited.has(cur)) continue;
				visited.add(cur);
				cluster.push(cur);
				for (const nb of adj.get(cur) ?? []) {
					if (!visited.has(nb)) queue.push(nb);
				}
			}
			clusters.push(cluster);
		}
		return clusters.sort((a, b) => b.length - a.length);
	}

	// ── Export formatters ───────────────────────────────────────────────────

	formatJSON(graph: TopologyGraph): string {
		return JSON.stringify(graph, null, 2);
	}

	formatYAML(graph: TopologyGraph): string {
		const lines: string[] = [
			`generatedAt: "${graph.generatedAt}"`,
			`vaultName: "${graph.vaultName}"`,
			`metadata:`,
			`  totalFiles: ${graph.metadata.totalFiles}`,
			`  totalFolders: ${graph.metadata.totalFolders}`,
			`  totalLinks: ${graph.metadata.totalLinks}`,
			`  maxDepth: ${graph.metadata.maxDepth}`,
			`  orphanCount: ${graph.metadata.orphanCount}`,
			`  hubNodes:`,
			...graph.metadata.hubNodes.map((h) => `    - "${h}"`),
			`nodes:`,
		];
		for (const n of graph.nodes) {
			lines.push(`  - id: "${n.id}"`);
			lines.push(`    label: "${n.label}"`);
			lines.push(`    type: ${n.type}`);
			lines.push(`    depth: ${n.depth}`);
			lines.push(`    links: [${n.links.map((l) => `"${l}"`).join(", ")}]`);
			lines.push(`    backlinks: [${n.backlinks.map((l) => `"${l}"`).join(", ")}]`);
		}
		lines.push(`edges:`);
		for (const e of graph.edges) {
			lines.push(`  - source: "${e.source}"`);
			lines.push(`    target: "${e.target}"`);
			lines.push(`    type: ${e.type}`);
			lines.push(`    weight: ${e.weight}`);
		}
		return lines.join("\n");
	}

	formatCSV(graph: TopologyGraph): string {
		const rows = [
			"id,label,type,depth,parent,links,backlinks,tags,wordCount,createdAt,modifiedAt",
		];
		for (const n of graph.nodes) {
			rows.push(
				[
					`"${n.id}"`,
					`"${n.label}"`,
					n.type,
					n.depth,
					n.parent ? `"${n.parent}"` : "",
					n.links.length,
					n.backlinks.length,
					n.tags.length,
					n.wordCount,
					n.createdAt,
					n.modifiedAt,
				].join(",")
			);
		}
		return rows.join("\n");
	}

	formatMarkdown(graph: TopologyGraph): string {
		const m = graph.metadata;
		const lines: string[] = [
			`# Vault Topology — ${graph.vaultName}`,
			``,
			`> Generated: ${graph.generatedAt}`,
			``,
			`## Summary`,
			``,
			`| Metric | Value |`,
			`|--------|-------|`,
			`| Files | ${m.totalFiles} |`,
			`| Folders | ${m.totalFolders} |`,
			`| Links | ${m.totalLinks} |`,
			`| Max Depth | ${m.maxDepth} |`,
			`| Orphans | ${m.orphanCount} |`,
			`| Clusters | ${m.clusters.length} |`,
			``,
			`## Hub Nodes`,
			``,
		];
		for (const id of m.hubNodes) {
			const node = graph.nodes.find((n) => n.id === id);
			if (!node) continue;
			const conns = node.links.length + node.backlinks.length;
			lines.push(`- [[${node.label}]] — ${conns} connections (↗${node.links.length} ↙${node.backlinks.length})`);
		}
		lines.push("", "## Node Inventory", "", "| Path | Type | Depth | Links | Backlinks | Tags |", "|------|------|-------|-------|-----------|------|");
		for (const n of graph.nodes) {
			lines.push(`| ${n.path} | ${n.type} | ${n.depth} | ${n.links.length} | ${n.backlinks.length} | ${n.tags.join(" ")} |`);
		}
		lines.push("", "## Clusters", "");
		graph.metadata.clusters.slice(0, 20).forEach((cluster, i) => {
			lines.push(`### Cluster ${i + 1} (${cluster.length} nodes)`, "");
			cluster.slice(0, 5).forEach((id) => {
				const n = graph.nodes.find((nd) => nd.id === id);
				if (n) lines.push(`- ${n.label}`);
			});
			if (cluster.length > 5) lines.push(`- … and ${cluster.length - 5} more`);
			lines.push("");
		});
		return lines.join("\n");
	}

	// ── Main action ─────────────────────────────────────────────────────────

	async generateAndExport() {
		new Notice("⏳ Building vault topology…");
		try {
			const graph = await this.buildTopology();
			const ext = this.settings.outputFormat;
			let content = "";
			if (ext === "json") content = this.formatJSON(graph);
			else if (ext === "yaml") content = this.formatYAML(graph);
			else if (ext === "csv") content = this.formatCSV(graph);
			else content = this.formatMarkdown(graph);

			const filename = `topology-${Date.now()}.${ext === "markdown" ? "md" : ext}`;
			const outputPath = this.settings.outputPath.replace(/\/$/, "") + "/" + filename;

			// Ensure folder exists
			const folder = this.settings.outputPath.replace(/\/$/, "");
			if (!this.app.vault.getAbstractFileByPath(folder)) {
				await this.app.vault.createFolder(folder);
			}

			await this.app.vault.create(outputPath, content);

			// Open preview
			await this.activateView();
			const leaf = this.app.workspace.getLeavesOfType(TOPOLOGY_VIEW_TYPE)[0];
			if (leaf?.view instanceof TopologyPreviewView) {
				(leaf.view as TopologyPreviewView).setGraph(graph);
			}

			new Notice(`✅ Topology saved to ${outputPath}`);
		} catch (e) {
			console.error(e);
			new Notice("❌ Topology generation failed. Check console.");
		}
	}

	async activateView() {
		const existing = this.app.workspace.getLeavesOfType(TOPOLOGY_VIEW_TYPE);
		if (existing.length) {
			this.app.workspace.revealLeaf(existing[0]);
			return;
		}
		const leaf = this.app.workspace.getRightLeaf(false);
		await leaf?.setViewState({ type: TOPOLOGY_VIEW_TYPE, active: true });
		if (leaf) this.app.workspace.revealLeaf(leaf);
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}
}

// ─── Settings Tab ─────────────────────────────────────────────────────────────

class TopologySettingTab extends PluginSettingTab {
	plugin: TopologyPlugin;

	constructor(app: App, plugin: TopologyPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		containerEl.createEl("h2", { text: "Vault Topology Settings" });

		new Setting(containerEl)
			.setName("Output Format")
			.setDesc("Format for the exported topology file")
			.addDropdown((drop) =>
				drop
					.addOption("json", "JSON")
					.addOption("yaml", "YAML")
					.addOption("csv", "CSV")
					.addOption("markdown", "Markdown")
					.setValue(this.plugin.settings.outputFormat)
					.onChange(async (val) => {
						this.plugin.settings.outputFormat = val as any;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Output Folder")
			.setDesc("Vault path where topology files will be saved")
			.addText((text) =>
				text
					.setPlaceholder("topology/")
					.setValue(this.plugin.settings.outputPath)
					.onChange(async (val) => {
						this.plugin.settings.outputPath = val;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Include Orphan Nodes")
			.setDesc("Include notes with no incoming or outgoing links")
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.includeOrphans)
					.onChange(async (val) => {
						this.plugin.settings.includeOrphans = val;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Include Tag-Sibling Edges")
			.setDesc("Connect notes that share the same tags")
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.includeTagEdges)
					.onChange(async (val) => {
						this.plugin.settings.includeTagEdges = val;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Exclude Folders")
			.setDesc("Comma-separated list of folders to skip")
			.addText((text) =>
				text
					.setPlaceholder(".obsidian,node_modules")
					.setValue(this.plugin.settings.excludeFolders)
					.onChange(async (val) => {
						this.plugin.settings.excludeFolders = val;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Max Depth")
			.setDesc("Maximum folder depth to traverse (99 = unlimited)")
			.addSlider((slider) =>
				slider
					.setLimits(1, 99, 1)
					.setValue(this.plugin.settings.maxDepth)
					.setDynamicTooltip()
					.onChange(async (val) => {
						this.plugin.settings.maxDepth = val;
						await this.plugin.saveSettings();
					})
			);
	}
}
