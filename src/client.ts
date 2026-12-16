// dsh-mcp-connectors client half：BoardUI 风格的跨 Agent MCP 管理面板。
// 布局：左侧 Agent 导航（浮动卡片）+ 右侧 KPI/服务器卡片网格；与 skills-manager 的表格布局无关。
// 纯 React.createElement，无 JSX 依赖；样式全部来自 board-css.ts 的 .dmm 作用域。

import * as React from "react";
import { createPortal } from "react-dom";
import { BOARD_CSS, PICKER_CSS } from "./board-css.js";
import { AGENT_ICONS } from "./agent-icons.js";
import {
  OFFICIAL_CATALOG, matchesCatalogEntry, expandCatalogSpec,
  type CatalogEntry, type CatalogField, type RankingEntry,
} from "./catalog-data.js";

const h = React.createElement;
const { useCallback, useEffect, useMemo, useRef, useState } = React;

// 构建期由 scripts/build.mjs 注入当前 package.json 的版本号；未注入时（如直接跑 ts）不显示
declare const __DMM_VERSION__: string;
const PLUGIN_VERSION = typeof __DMM_VERSION__ !== "undefined" ? __DMM_VERSION__ : "";
const REPO_URL = "https://github.com/elegant01/dsh-mcp-connectors";

// ---------- 类型（与 host 端对齐） ----------
type TransportKind = "stdio" | "http" | "sse";
interface McpServerSpec {
  command?: string; args?: string[]; env?: Record<string, string>;
  url?: string; headers?: Record<string, string>; extra?: Record<string, unknown>;
}
interface ServerView { name: string; transport: TransportKind; summary: string; spec: McpServerSpec; enabled: boolean; managed?: boolean; }
interface SourceView {
  key: string; label: string; path: string | null; exists: boolean; writable: boolean;
  format: string; error?: string; servers: ServerView[]; overridden?: boolean; discovered?: boolean;
  group?: string; groupLabel?: string; managedRows?: boolean; active?: boolean;
}
interface BackupEntry { id: string; sourceKey: string; sourceLabel: string; file: string; targetPath: string; createdAt: string; reason: string; size: number; }
interface Snapshot {
  sources: SourceView[]; backups: BackupEntry[]; warnings: { code: string; error: string }[];
  order?: Record<string, string[]>;
  profileFilter?: string[] | null;
}

interface SlotsService {
  register(meta: Record<string, unknown>, component?: unknown): (() => void) | unknown;
  inject(name: string, declareFn: () => unknown): (() => void) | unknown;
  entries?(key: string): readonly unknown[];
}
interface LocaleService { bind(ns: string): (key: string, params?: Record<string, unknown>) => string; }
interface ClientContext {
  slots?: SlotsService;
  locale?: LocaleService;
  get?: (name: string) => unknown;
  inject?: (names: string[], fn: (scope: ClientContext) => void) => unknown;
  remote?: RemoteService;
  commandUi?: { register(contribution: Record<string, unknown>): (() => void) | unknown };
}
interface RemoteService {
  mcpManager?: {
    watch?: (signal: AbortSignal) => AsyncIterable<ManagedServerView[]>;
    probe?: (name: string, signal: AbortSignal) => Promise<Record<string, unknown>>;
    restart?: (name: string) => Promise<unknown>;
  };
}
interface ManagedStatus {
  state: "connected" | "connecting" | "reconnecting" | "failed" | "waiting-authorization" | "waiting-credentials" | "closed" | "disabled";
  [key: string]: unknown;
}
interface ManagedServerView {
  name: string;
  configured?: boolean;
  status?: ManagedStatus;
  authorization?: { phase?: string; authorizationUrl?: string; lastError?: string };
}

// ---------- 词典 ----------
type Dict = Record<string, string>;
export const ZH: Dict = {
  title: "连接器",
  subtitle: "统一管理本机各 Agent 的 MCP 服务器配置",
  brandSub: "跨 Agent 配置中心",
  navAll: "全部服务器",
  navBackups: "备份与回退",
  navSources: "AGENT 来源",
  navGeneral: "总览",
  githubStar: "GitHub · Star",
  githubStarHint: "在 GitHub 上给项目点个 Star 支持一下",
  versionHint: "当前安装的插件版本",
  searchPlaceholder: "搜索服务器名、命令或地址…",
  refresh: "刷新",
  addServer: "添加服务器",
  kpiAgents: "Agent 来源",
  kpiServers: "服务器总数",
  kpiEnabled: "已启用",
  kpiBackups: "配置备份",
  filterStatus: "状态",
  statusAll: "全部状态",
  statusOn: "运行中",
  statusOff: "已停用",
  filterProfile: "DSH Profile",
  profileAll: "全部 Profile",
  profileActive: "运行中",
  collapse: "收起",
  expand: "展开",
  collapseAll: "全部收起",
  expandAll: "全部展开",
  filterAgentAll: "全部 Agent",
  switchEnable: "启用",
  switchDisable: "停用",
  empty: "没有匹配的服务器。",
  emptySource: "该来源还没有 MCP 服务器。",
  loading: "正在读取各 Agent 配置…",
  loadFailed: "读取失败",
  serversUnit: "台",
  detailEdit: "编辑",
  detailDelete: "删除",
  detailJson: "JSON",
  enabledTag: "运行中",
  disabledTag: "已停用",
  readonlyTag: "只读",
  customTag: "自定义",
  autoTag: "自动发现",
  overriddenTag: "路径已改",
  errorTag: "解析失败",
  configPath: "配置文件",
  addSource: "添加来源",
  editPath: "改路径",
  restore: "回退到此版本",
  deleteBackup: "删除备份",
  backupReason: "操作",
  backupEmpty: "还没有备份。每次写配置前会自动留存一份。",
  modalAddTitle: "添加 MCP 服务器",
  modalEditTitle: "编辑 MCP 服务器",
  fieldSource: "写入目标",
  fieldName: "名称",
  fieldTransport: "类型",
  fieldCommand: "启动命令",
  fieldArgs: "参数（每行一个）",
  fieldEnv: "环境变量（KEY=VALUE 每行一个）",
  fieldUrl: "服务地址",
  fieldHeaders: "请求头（KEY=VALUE 每行一个）",
  fieldRaw: "完整 JSON 定义",
  modeForm: "表单",
  modeRaw: "JSON",
  cancel: "取消",
  save: "保存",
  confirmDeleteTitle: "删除服务器？",
  confirmDeleteDesc: "将从配置文件中移除，删除前会自动备份。",
  confirmDelete: "删除",
  confirmRestoreTitle: "回退配置？",
  confirmRestoreDesc: "配置文件将恢复到此备份的内容。回退前会先备份当前内容。",
  confirmRestore: "回退",
  rootPathTitle: "修改配置文件路径",
  rootPathSave: "保存",
  rootPathReset: "恢复默认",
  customSourceTitle: "添加自定义来源",
  customSourcePath: "配置文件路径",
  customSourceLabel: "显示名（可选）",
  toastSaved: "已保存",
  toastDeleted: "已删除",
  toastEnabled: "已启用",
  toastDisabled: "已停用",
  toastRestored: "已回退",
  toastFailed: "操作失败",
  themeToggle: "切换主题",
  openFolder: "打开所在文件夹",
  backToTop: "回到顶部",
  discover: "发现连接器",
  catalogTitle: "发现连接器",
  catalogSubtitle: "从 MCP Registry、mcp.so、Qoder、TraeWork 或 WorkBuddy 市场发现连接器，选中 Agent 后一键安装",
  catalogOfficial: "官方参考",
  catalogRegistry: "在线发现",
  catalogSearchPlaceholder: "搜索 MCP Registry（名称 / 描述）…",
  catalogSearch: "搜索",
  catalogRegistryHint: "数据来自官方 MCP Registry。安装前请确认来源可信——它会在对应 Agent 启动时运行。",
  catalogInstall: "安装",
  catalogInstalled: "已安装",
  catalogUninstall: "卸载",
  catalogConfirmUninstall: "确认卸载",
  catalogTargets: "安装到",
  catalogName: "服务器名称",
  catalogNoTargets: "没有可写入的 Agent 配置。",
  catalogNoResults: "没有匹配的连接器。",
  catalogLoading: "正在连接 MCP Registry…",
  catalogFailed: "加载失败",
  catalogRequired: "必填",
  catalogInstallDone: "安装完成",
  catalogUninstallDone: "已卸载",
  catalogPartial: "部分目标失败",
  catalogBack: "返回列表",
  catalogEmptyQuery: "输入关键词搜索，或直接浏览最新收录。",
  catalogSourceRepo: "modelcontextprotocol/servers",
  catalogDetails: "详情",
  catalogRepository: "仓库地址",
  catalogWebsite: "官网 / 文档",
  catalogCommand: "启动命令",
  catalogPackage: "包",
  catalogTransport: "传输方式",
  catalogRegistryName: "Registry 名称",
  catalogEnvVars: "环境变量",
  catalogParams: "安装参数",
  catalogInstalledIn: "已安装于",
  catalogBasicInfo: "基本信息",
  catalogNoRepo: "该条目没有附带仓库地址（可能是托管服务）。",
  catalogDetailHint: "参数里的 <…> 表示安装时需要填写的字段。",
  catalogReadme: "README",
  catalogReadmeLoading: "正在读取仓库 README…",
  catalogReadmeFailed: "README 读取失败",
  catalogReadmeTruncated: "README 过长，仅显示前 600 行；完整内容请查看原文。",
  catalogViewOnGitHub: "在 GitHub 查看",
  catalogLoadMore: "加载更多",
  catalogLoaded: "已加载",
  catalogOfficialHint: "官方仓库只维护少量参考实现。完整目录请切到「在线发现」（官方 MCP Registry，收录数千个可安装服务器）。",
  catalogMcpso: "mcp.so 热门",
  catalogMcpsoHint: "只展示 mcp.so 排行榜 Top 100（只读），点条目跳转 mcp.so 看详情。",
  catalogMcpsoLoading: "正在读取 mcp.so 排行榜…",
  catalogMcpsoFailed: "mcp.so 排行榜加载失败",
  catalogMcpsoStale: "当前无法访问 mcp.so，显示的是上次成功抓取的缓存。",
  catalogMcpsoFetched: "抓取时间",
  catalogOpenOnMcpso: "在 mcp.so 查看",
  catalogRankMonthly: "月搜",
  catalogRankStars: "星标",
  catalogRankScore: "评分",
  catalogWorkbuddy: "WorkBuddy 连接器",
  catalogWorkbuddyHint: "读取本机 WorkBuddy 官方连接器市场；MCP 类型可安装到 WorkBuddy，CLI 类型仅展示。",
  catalogWorkbuddyLoading: "正在读取 WorkBuddy 连接器…",
  catalogWorkbuddyFailed: "WorkBuddy 连接器读取失败",
  catalogQoder: "Qoder 连接器市场",
  catalogQoderHint: "读取 Qoder 官方连接器市场（公开接口）。OAuth 连接器可一键写入 Qoder；网关托管或需要 API Key 的连接器请到 Qoder 市场内安装。",
  catalogQoderLoading: "正在读取 Qoder 连接器市场…",
  catalogQoderFailed: "Qoder 连接器市场读取失败",
  catalogQoderStale: "当前无法访问 Qoder 市场，显示的是上次成功抓取的缓存。",
  catalogQoderDetailLoading: "正在读取连接器详情…",
  catalogQoderDetailFailed: "Qoder 连接器详情读取失败",
  catalogTrae: "TraeWork MCP 市场",
  catalogTraeHint: "读取 TraeWork 内置的 MCP 市场（公开接口，收录数百个可安装的 stdio 服务器），可一键安装到任意 Agent。",
  catalogTraeLoading: "正在读取 TraeWork MCP 市场…",
  catalogTraeFailed: "TraeWork MCP 市场读取失败",
  catalogTraeStale: "当前无法访问 TraeWork 市场，显示的是上次成功抓取的缓存。",
  catalogOfflineHidden: "当前访问不了外网，已隐藏「在线发现」和「mcp.so 热门」两个来源。",
  catalogBrowseOnly: "仅浏览",
  catalogInstallable: "可安装",
  catalogCliOnly: "CLI（仅 WorkBuddy）",
  catalogFilter: "筛选",
  catalogRetry: "重试",
  catalogExamples: "使用示例",
  catalogGetCredential: "获取凭据 / 查看文档",
  catalogFixedTarget: "安装目标固定为",
  catalogWbNotInstalled: "未检测到 WorkBuddy 连接器市场。",
  catalogConnectorsUnit: "个连接器",
  catalogOfflineTitle: "离线可用的内置参考实现",
  catalogOfflineHint: "在线来源都不可用，且本机没有 WorkBuddy 连接器；下面这 7 个官方参考实现不需要联网即可安装。",
  catalogRankDetailLoading: "正在读取 mcp.so 详情…",
  catalogRankDetailFailed: "mcp.so 详情读取失败",
  catalogRankNoConfig: "该条目在 mcp.so 详情页没有可用的安装配置，只能跳转查看。",
  pickerTitle: "DSH 连接器",
  pickerHint: "开关会直接写入 DSH 的 MCP 配置文件",
  pickerEmpty: "DSH 还没有配置连接器，去「设置 › 连接器」添加。",
  pickerLoading: "正在读取连接器…",
  pickerFailed: "读取失败",
  pickerOpenSettings: "前往设置页",
  pickerSearch: "搜索连接器…",
  pickerNoMatch: "没有匹配的连接器",
  pickerDiscover: "发现新连接器",
  statusConnected: "已连接",
  statusConnecting: "连接中",
  statusReconnecting: "重连中",
  statusFailed: "已停止",
  statusAuth: "待授权",
  statusCredentials: "待凭据",
  statusClosed: "已断开",
  statusDisabled: "已停用",
  toolsUnit: "个工具",
  managedTag: "受管",
  migrateOne: "迁移",
  migrateHint: "改成 DSH 0.3 的受管服务器行，拿回实时状态、测试与重连",
  migrateTitle: "迁移为受管服务器？",
  migrateDesc: "会改成 DSH 0.3 的受管服务器行；mcp-client 专有字段会被丢弃，重启后由 DSH 管理器接管，写入前自动备份。",
  migrateConfirm: "迁移",
  toastMigrated: "已迁移为受管服务器",
  runtimeProbe: "测试连接",
  runtimeRestart: "重新连接",
  runtimeUnavailable: "当前 DSH 没有提供 MCP 运行时接口",
  toastProbe: "连接成功",
  toastProbeFailed: "连接失败",
  toastRestarted: "已请求重连",
  transferTitle: "同步到其他 Agent",
  transferHint: "服务器定义会复制到选中的 Agent；不会复制停用状态。",
  transferSearch: "搜索 Agent 或路径…",
  transferEmpty: "没有可写入的目标",
  transferConfirm: "同步",
  toastTransferred: "已同步",
  healthTitle: "MCP 连接器异常",
  healthRestart: "重连",
  healthOpen: "打开连接器设置",
  commandLabel: "MCP 连接器",
  commandDesc: "搜索并开关 DSH 连接器",
  commandSearchPlaceholder: "搜索连接器…",
  commandSearchEmpty: "DSH 还没有连接器",
  commandSearchNoResults: "没有匹配的连接器",
  toastCommandFailed: "操作失败",
  nativeAction: "跨 Agent 连接器",
  pluginTabLabel: "MCP 连接器",
  runtimeSection: "运行时连接器",
  runtimeSectionHint: "由 DSH 管理器或其他插件注册，未出现在上述配置文件中；只能查看状态和重连。",
};
const EN: Dict = {
  title: "Connectors",
  subtitle: "Manage MCP server configs across local AI agents",
  brandSub: "Cross-agent config hub",
  navAll: "All servers",
  navBackups: "Backups & rollback",
  navSources: "AGENT SOURCES",
  navGeneral: "Overview",
  githubStar: "Star on GitHub",
  githubStarHint: "Star the project on GitHub to support it",
  versionHint: "Currently installed plugin version",
  searchPlaceholder: "Search name, command or URL…",
  refresh: "Refresh",
  addServer: "Add server",
  kpiAgents: "Agent sources",
  kpiServers: "Total servers",
  kpiEnabled: "Enabled",
  kpiBackups: "Config backups",
  filterStatus: "Status",
  statusAll: "All status",
  statusOn: "Active",
  statusOff: "Disabled",
  filterProfile: "DSH profile",
  profileAll: "All profiles",
  profileActive: "running",
  collapse: "Collapse",
  expand: "Expand",
  collapseAll: "Collapse all",
  expandAll: "Expand all",
  filterAgentAll: "All agents",
  switchEnable: "Enable",
  switchDisable: "Disable",
  empty: "No matching servers.",
  emptySource: "No MCP servers in this source yet.",
  loading: "Reading agent configs…",
  loadFailed: "Failed to load",
  serversUnit: "",
  detailEdit: "Edit",
  detailDelete: "Delete",
  detailJson: "JSON",
  enabledTag: "Active",
  disabledTag: "Disabled",
  readonlyTag: "Read-only",
  customTag: "Custom",
  autoTag: "Auto-detected",
  overriddenTag: "Path changed",
  errorTag: "Parse error",
  configPath: "Config file",
  addSource: "Add source",
  editPath: "Edit path",
  restore: "Restore this version",
  deleteBackup: "Delete backup",
  backupReason: "Action",
  backupEmpty: "No backups yet. One is saved automatically before every write.",
  modalAddTitle: "Add MCP server",
  modalEditTitle: "Edit MCP server",
  fieldSource: "Target source",
  fieldName: "Name",
  fieldTransport: "Type",
  fieldCommand: "Command",
  fieldArgs: "Args (one per line)",
  fieldEnv: "Env (KEY=VALUE per line)",
  fieldUrl: "Server URL",
  fieldHeaders: "Headers (KEY=VALUE per line)",
  fieldRaw: "Full JSON definition",
  modeForm: "Form",
  modeRaw: "JSON",
  cancel: "Cancel",
  save: "Save",
  confirmDeleteTitle: "Delete server?",
  confirmDeleteDesc: "It will be removed from the config file. A backup is saved first.",
  confirmDelete: "Delete",
  confirmRestoreTitle: "Restore config?",
  confirmRestoreDesc: "The config file will be restored to this backup. The current content is backed up first.",
  confirmRestore: "Restore",
  rootPathTitle: "Change config file path",
  rootPathSave: "Save",
  rootPathReset: "Reset to default",
  customSourceTitle: "Add custom source",
  customSourcePath: "Config file path",
  customSourceLabel: "Label (optional)",
  toastSaved: "Saved",
  toastDeleted: "Deleted",
  toastEnabled: "Enabled",
  toastDisabled: "Disabled",
  toastRestored: "Restored",
  toastFailed: "Operation failed",
  themeToggle: "Toggle theme",
  openFolder: "Open folder",
  backToTop: "Back to top",
  discover: "Discover connectors",
  catalogTitle: "Discover connectors",
  catalogSubtitle: "Find connectors on MCP Registry, mcp.so, the Qoder or TraeWork marketplaces or WorkBuddy, then install into the selected agents",
  catalogOfficial: "Official reference",
  catalogRegistry: "Online",
  catalogSearchPlaceholder: "Search MCP Registry (name / description)…",
  catalogSearch: "Search",
  catalogRegistryHint: "Data comes from the official MCP Registry. Verify the source before installing — it runs inside the selected agent.",
  catalogInstall: "Install",
  catalogInstalled: "Installed",
  catalogUninstall: "Uninstall",
  catalogConfirmUninstall: "Confirm uninstall",
  catalogTargets: "Install into",
  catalogName: "Server name",
  catalogNoTargets: "No writable agent configs.",
  catalogNoResults: "No matching connectors.",
  catalogLoading: "Connecting to MCP Registry…",
  catalogFailed: "Failed to load",
  catalogRequired: "required",
  catalogInstallDone: "Installed",
  catalogUninstallDone: "Uninstalled",
  catalogPartial: "Some targets failed",
  catalogBack: "Back to list",
  catalogEmptyQuery: "Type a keyword to search, or browse the latest entries.",
  catalogSourceRepo: "modelcontextprotocol/servers",
  catalogDetails: "Details",
  catalogRepository: "Repository",
  catalogWebsite: "Website / docs",
  catalogCommand: "Launch command",
  catalogPackage: "Package",
  catalogTransport: "Transport",
  catalogRegistryName: "Registry name",
  catalogEnvVars: "Environment",
  catalogParams: "Install parameters",
  catalogInstalledIn: "Installed in",
  catalogBasicInfo: "Basics",
  catalogNoRepo: "No repository is attached (probably a hosted service).",
  catalogDetailHint: "<…> in the command marks a field you fill in when installing.",
  catalogReadme: "README",
  catalogReadmeLoading: "Loading repository README…",
  catalogReadmeFailed: "Failed to load README",
  catalogReadmeTruncated: "README is long; only the first 600 lines are shown. Open the source for the full file.",
  catalogViewOnGitHub: "View on GitHub",
  catalogLoadMore: "Load more",
  catalogLoaded: "Loaded",
  catalogOfficialHint: "The official repository only maintains a small set of reference implementations. Switch to Online (the official MCP Registry) for the full, installable catalog.",
  catalogMcpso: "mcp.so Top 100",
  catalogMcpsoHint: "Read-only view of the mcp.so rankings Top 100. Click an entry to open its mcp.so page.",
  catalogMcpsoLoading: "Loading mcp.so rankings…",
  catalogMcpsoFailed: "Failed to load mcp.so rankings",
  catalogMcpsoStale: "mcp.so is unreachable; showing the last successful snapshot.",
  catalogMcpsoFetched: "Fetched",
  catalogOpenOnMcpso: "Open on mcp.so",
  catalogRankMonthly: "Monthly searches",
  catalogRankStars: "Stars",
  catalogRankScore: "Score",
  catalogWorkbuddy: "WorkBuddy connectors",
  catalogWorkbuddyHint: "Reads the local WorkBuddy official connector marketplace. MCP connectors install into WorkBuddy; CLI connectors are browse-only.",
  catalogWorkbuddyLoading: "Loading WorkBuddy connectors…",
  catalogWorkbuddyFailed: "Failed to load WorkBuddy connectors",
  catalogQoder: "Qoder connectors",
  catalogQoderHint: "Reads the official Qoder connector marketplace (public API). OAuth connectors can be written into Qoder directly; gateway-hosted or API-key connectors must be installed inside Qoder.",
  catalogQoderLoading: "Loading Qoder connectors…",
  catalogQoderFailed: "Failed to load Qoder connectors",
  catalogQoderStale: "The Qoder marketplace is unreachable; showing the last successful snapshot.",
  catalogQoderDetailLoading: "Loading connector details…",
  catalogQoderDetailFailed: "Failed to load Qoder connector details",
  catalogTrae: "TraeWork MCP market",
  catalogTraeHint: "Reads the MCP marketplace built into TraeWork (public API, hundreds of installable stdio servers) and installs into any agent.",
  catalogTraeLoading: "Loading the TraeWork MCP market…",
  catalogTraeFailed: "Failed to load the TraeWork MCP market",
  catalogTraeStale: "The TraeWork marketplace is unreachable; showing the last successful snapshot.",
  catalogOfflineHidden: "The internet is unreachable, so the Online discovery and mcp.so tabs are hidden.",
  catalogBrowseOnly: "Browse only",
  catalogInstallable: "Installable",
  catalogCliOnly: "CLI (WorkBuddy only)",
  catalogFilter: "Filter",
  catalogRetry: "Retry",
  catalogExamples: "Examples",
  catalogGetCredential: "Get credentials / docs",
  catalogFixedTarget: "Target is fixed to",
  catalogWbNotInstalled: "WorkBuddy connector marketplace was not found.",
  catalogConnectorsUnit: "connectors",
  catalogOfflineTitle: "Built-in reference implementations (offline)",
  catalogOfflineHint: "All online sources are unavailable and WorkBuddy is not installed. These 7 official reference implementations can be installed without network access.",
  catalogRankDetailLoading: "Loading mcp.so details…",
  catalogRankDetailFailed: "Failed to load mcp.so details",
  catalogRankNoConfig: "No install configuration was found on this mcp.so page; it is browse-only.",
  pickerTitle: "DSH connectors",
  pickerHint: "Toggles are written straight into DSH's MCP config file",
  pickerEmpty: "No connectors configured for DSH yet — add one under Settings › Connectors.",
  pickerLoading: "Reading connectors…",
  pickerFailed: "Failed to load",
  pickerOpenSettings: "Open settings",
  pickerSearch: "Search connectors…",
  pickerNoMatch: "No matching connectors",
  pickerDiscover: "Discover connectors",
  statusConnected: "Connected",
  statusConnecting: "Connecting",
  statusReconnecting: "Reconnecting",
  statusFailed: "Stopped",
  statusAuth: "Authorization needed",
  statusCredentials: "Credentials needed",
  statusClosed: "Disconnected",
  statusDisabled: "Disabled",
  toolsUnit: "tools",
  managedTag: "Managed",
  migrateOne: "Migrate",
  migrateHint: "Convert to a DSH 0.3 managed server row to get live status, probe, and restart",
  migrateTitle: "Migrate to a managed server?",
  migrateDesc: "The row becomes a DSH 0.3 managed server row; mcp-client-only fields are dropped. The DSH manager takes over after restart, and a backup is written first.",
  migrateConfirm: "Migrate",
  toastMigrated: "Migrated to a managed server",
  runtimeProbe: "Test connection",
  runtimeRestart: "Reconnect",
  runtimeUnavailable: "This DSH runtime does not expose the MCP runtime API",
  toastProbe: "Connection succeeded",
  toastProbeFailed: "Connection failed",
  toastRestarted: "Reconnect requested",
  transferTitle: "Sync to other agents",
  transferHint: "The server definition is copied to the selected agents; disabled state is not copied.",
  transferSearch: "Search agents or paths…",
  transferEmpty: "No writable targets",
  transferConfirm: "Sync",
  toastTransferred: "Synced",
  healthTitle: "MCP connector problems",
  healthRestart: "Reconnect",
  healthOpen: "Open connector settings",
  commandLabel: "MCP connectors",
  commandDesc: "Search and toggle DSH connectors",
  commandSearchPlaceholder: "Search connectors…",
  commandSearchEmpty: "No connectors configured for DSH",
  commandSearchNoResults: "No matching connectors",
  toastCommandFailed: "Action failed",
  nativeAction: "Cross-agent connectors",
  pluginTabLabel: "MCP connectors",
  runtimeSection: "Runtime connectors",
  runtimeSectionHint: "Registered by the DSH manager or other plugins, not in the config files above; status and reconnect only.",
};

function makeT(ctx: ClientContext): (key: string) => string {
  let hostT: ((key: string) => string) | null = null;
  try {
    if (ctx.locale && typeof ctx.locale.bind === "function") hostT = ctx.locale.bind("mcp-manager");
  } catch { /* 宿主词典缺失时回退内置 */ }
  const zh = typeof navigator !== "undefined" && (navigator.language || "zh").toLowerCase().startsWith("zh");
  const fallback = zh ? ZH : EN;
  return (key: string) => {
    if (hostT) {
      try {
        const v = hostT(key);
        if (v && v !== key) return v;
      } catch { /* ignore */ }
    }
    return fallback[key] ?? key;
  };
}

// ---------- API ----------
const API_PREFIX = "/api/dsh-mcp-connectors";
const MUTATION_HEADERS = { "content-type": "application/json", "x-dsh-mcp-connectors": "1" };

function resolveApiUrl(path: string): string {
  let base = "/";
  try {
    base = document.baseURI || "/";
  } catch { /* ignore */ }
  return new URL(`${API_PREFIX}${path}`, base).toString();
}

async function callApi<T = unknown>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(resolveApiUrl(path), options);
  let payload: { ok?: boolean; data?: T; error?: string } | null = null;
  try {
    payload = await res.json();
  } catch {
    if (res.status === 404) {
      throw new Error(
        typeof navigator !== "undefined" && (navigator.language || "zh").toLowerCase().startsWith("zh")
          ? "插件 API 路由未注册，请从托盘完全退出 DSH 后重启"
          : "Plugin API routes are not registered. Fully quit DSH from the tray and restart it.",
      );
    }
    throw new Error(`non-JSON response (HTTP ${res.status})`);
  }
  if (!payload || payload.ok !== true) throw new Error(payload?.error || `HTTP ${res.status}`);
  return payload.data as T;
}

// ---------- agent 品牌图标 ----------
const NORMALIZED_ICONS: Array<[string, string]> = Object.keys(AGENT_ICONS)
  .filter((k) => k !== "fallback")
  .map((k) => [k.replace(/[^a-z0-9]/g, ""), k]);

function agentIcon(key: string, size = 14, label?: string) {
  let iconKey = AGENT_ICONS[key] ? key : null;
  // 自动发现的来源没有固定图标：按显示名归一化后包含匹配（如 "kimi-code" → kimicode）
  if (!iconKey && label) {
    const norm = label.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (norm.length >= 4) {
      const hit = NORMALIZED_ICONS.find(([nk]) => norm.includes(nk) || (nk.length >= 4 && nk.includes(norm)));
      if (hit) iconKey = hit[1];
    }
  }
  const svg = AGENT_ICONS[iconKey ?? "fallback"] ?? AGENT_ICONS.fallback;
  return h("span", {
    className: "dmm-agent-icon",
    style: { fontSize: size },
    dangerouslySetInnerHTML: { __html: svg },
  });
}

// ---------- 小图标 ----------
function icon(path: string, size = 14) {
  return h("svg", { viewBox: "0 0 16 16", width: size, height: size, fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true },
    h("path", { d: path }));
}
const ICONS = {
  search: "M7 12.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11zM11 11l3.5 3.5",
  refresh: "M13.5 8a5.5 5.5 0 1 1-1.61-3.89M13.5 1.5v3h-3",
  plus: "M8 3v10M3 8h10",
  edit: "M11.3 2.7a1.4 1.4 0 0 1 2 2L5 13l-2.6.6L3 11z",
  trash: "M3 4h10M6.5 4V2.8a.8.8 0 0 1 .8-.8h1.4a.8.8 0 0 1 .8.8V4m2.5 0v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4",
  sun: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8 1.5v1.2M8 13.3v1.2M14.5 8h-1.2M2.7 8H1.5M12.6 3.4l-.9.9M4.3 11.7l-.9.9M12.6 12.6l-.9-.9M4.3 4.3l-.9-.9",
  moon: "M13.5 9.5A5.5 5.5 0 0 1 6.5 2.5a5.5 5.5 0 1 0 7 7z",
  restore: "M2.5 8a5.5 5.5 0 1 0 1.61-3.89M2.5 1.5v3h3",
  close: "M4 4l8 8M12 4l-8 8",
  folder: "M2 4.5A1.5 1.5 0 0 1 3.5 3h2.6a1.5 1.5 0 0 1 1.06.44L8.3 4.6a1.5 1.5 0 0 0 1.06.44h3.14A1.5 1.5 0 0 1 14 6.55v5.95a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 12.5z",
  chevron: "M4 6l4 4 4-4",
  fold: "M4 8h8M4 12h8M4 4h8",
  bolt: "M9 1.5L3.5 9H8l-1 5.5L12.5 7H8z",
  plug: "M5.5 2v3M10.5 2v3M3.5 5h9v2.5a4.5 4.5 0 0 1-9 0zM8 12v2.5",
  sync: "M3 5.5h9M9 2.5l3 3-3 3M13 10.5H4M7 13.5l-3-3 3-3",
  pulse: "M1.5 8h3l1.5-4 2.5 8 1.5-4h4",
};

function GitHubMark(size = 13) {
  return h("svg", { viewBox: "0 0 16 16", width: size, height: size, fill: "currentColor", "aria-hidden": true },
    h("path", { d: "M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" }));
}

function StarIcon(size = 13) {
  return h("svg", {
    viewBox: "0 0 16 16", width: size, height: size, className: "dmm-gh-star",
    fill: "none", stroke: "currentColor", strokeWidth: 1.4, strokeLinejoin: "round", "aria-hidden": true,
  },
    h("path", { d: "M8 1.8l1.9 3.86 4.26.62-3.08 3 .73 4.24L8 11.51l-3.81 2 .73-4.24-3.08-3 4.26-.62z" }));
}

// ---------- 主题：跟随 DSH 宿主，不做自己的开关 ----------
function detectHostTheme(): "light" | "dark" {
  try {
    const probes = [document.documentElement, document.body].filter(Boolean) as HTMLElement[];
    for (const el of probes) {
      const dt = (el.getAttribute("data-theme") || el.getAttribute("data-mode") || "").toLowerCase();
      if (dt.includes("dark")) return "dark";
      if (dt.includes("light")) return "light";
      const cls = String(el.className || "");
      if (/(^|[\s_-])dark([\s_-]|$)/i.test(cls)) return "dark";
      if (/(^|[\s_-])light([\s_-]|$)/i.test(cls)) return "light";
    }
    // 属性里找不到就按宿主背景亮度判
    if (document.body) {
      const bg = getComputedStyle(document.body).backgroundColor;
      const m = bg.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/);
      if (m && (m[4] === undefined || Number(m[4]) > 0.1)) {
        const lum = 0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3]);
        if (lum < 128) return "dark";
        if (lum > 200) return "light";
      }
    }
  } catch { /* 落到系统偏好 */ }
  if (typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
  return "light";
}

function useHostTheme(): "light" | "dark" {
  const [theme, setTheme] = useState<"light" | "dark">(() => detectHostTheme());
  useEffect(() => {
    const update = () => setTheme(detectHostTheme());
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme", "data-mode", "style"] });
    if (document.body) {
      observer.observe(document.body, { attributes: true, attributeFilter: ["class", "data-theme", "data-mode", "style"] });
    }
    const mq = typeof matchMedia !== "undefined" ? matchMedia("(prefers-color-scheme: dark)") : null;
    mq?.addEventListener?.("change", update);
    return () => {
      observer.disconnect();
      mq?.removeEventListener?.("change", update);
    };
  }, []);
  return theme;
}

// ---------- DSH 0.3 受管服务器状态（mcpManager Remote） ----------
function managerOf(ctx: ClientContext | undefined): RemoteService["mcpManager"] | undefined {
  try {
    const remote = ctx?.remote ?? (ctx?.get?.("remote") as RemoteService | undefined);
    return remote?.mcpManager;
  } catch {
    return undefined;
  }
}

/** 订阅 mcpManager.watch；0.2/未启用远程时静默返回空状态。 */
function useManagedStatus(ctx: ClientContext | undefined): { servers: ManagedServerView[]; available: boolean } {
  const [servers, setServers] = useState<ManagedServerView[]>([]);
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (!ctx) return;
    let disposed = false;
    const controller = new AbortController();
    const start = (): boolean => {
      const manager = managerOf(ctx);
      if (!manager?.watch) return false;
      setAvailable(true);
      void (async () => {
        try {
          for await (const list of manager.watch!(controller.signal)) {
            if (disposed) return;
            setServers(Array.isArray(list) ? list : []);
          }
        } catch { /* 远程未挂载或已断开：保持空状态 */ }
      })();
      return true;
    };
    if (!start()) {
      try {
        ctx.inject?.(["remote", "remote.mcpManager"], () => { if (!disposed) start(); });
      } catch { /* 老宿主没有该服务 */ }
    }
    return () => { disposed = true; controller.abort(); };
  }, [ctx]);
  return { servers, available };
}

function statusMeta(view: ManagedServerView | undefined): { tone: string; key: string; detail?: string } | null {
  const status = view?.status;
  if (!status) return null;
  const lastError = typeof status.lastError === "string" ? status.lastError : undefined;
  switch (status.state) {
    case "connected": return { tone: "green", key: "statusConnected", detail: String(status.toolCount ?? 0) };
    case "connecting": return { tone: "yellow", key: "statusConnecting" };
    case "reconnecting": return { tone: "yellow", key: "statusReconnecting", detail: lastError };
    case "failed": return { tone: "red", key: "statusFailed", detail: lastError };
    case "waiting-authorization": return { tone: "yellow", key: "statusAuth" };
    case "waiting-credentials": return { tone: "yellow", key: "statusCredentials", detail: lastError };
    case "closed": return { tone: "gray", key: "statusClosed" };
    case "disabled": return { tone: "gray", key: "statusDisabled" };
    default: return null;
  }
}

// ---------- 弹窗外壳：ESC 只关最上层弹窗，不透传给宿主（宿主 ESC 会关整个设置页） ----------
function ModalShell(props: { onClose: () => void; wide?: boolean; fixedHeight?: boolean; children?: React.ReactNode }) {
  const { onClose, wide, fixedHeight, children } = props;
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onClose();
    };
    // capture + stopImmediatePropagation：抢在宿主的 ESC 处理之前，并把同目标的监听也挡掉
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [onClose]);
  return h("div", {
    className: "dmm-overlay",
    onMouseDown: (e: React.MouseEvent) => { if (e.target === e.currentTarget) onClose(); },
  }, h("div", {
    className: fixedHeight ? "dmm-modal dmm-modal-fixed" : "dmm-modal",
    style: wide ? { width: 680 } : undefined,
  }, children));
}

// ---------- Modal ----------
type ModalState =
  | { type: "edit"; source: string; name?: string; spec?: McpServerSpec }
  | { type: "delete"; source: string; name: string }
  | { type: "restore"; backup: BackupEntry }
  | { type: "deleteBackup"; backup: BackupEntry }
  | { type: "rootPath"; source: SourceView }
  | { type: "customSource" }
  | { type: "catalog" }
  | { type: "json"; name: string; spec: McpServerSpec }
  | { type: "transfer"; source: SourceView; name: string }
  | { type: "migrate"; source: SourceView; names: string[] }
  | null;

interface Toast { id: number; text: string; err?: boolean; }

// ---------- 主组件 ----------
export function McpManagerApp(props: { t: (k: string) => string; ctx?: ClientContext }) {
  const { t, ctx } = props;
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [nav, setNav] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "on" | "off">("all");
  const [modal, setModal] = useState<ModalState>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  // 不跨会话记忆：各 Agent 的连接器列表每次打开面板都从收起开始
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const theme = useHostTheme();
  const toastSeq = useRef(0);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const scrollerRef = useRef<HTMLElement | null>(null);
  const [showTop, setShowTop] = useState(false);
  const [topPos, setTopPos] = useState<{ right: number; bottom: number }>({ right: 24, bottom: 24 });

  // 回到顶部：滚动容器在设置页里可能是任意一层，且挂载时页面还没撑开，
  // 所以不做一次性探测 —— 用 document 捕获阶段接住所有 scroll 事件（scroll 不冒泡但能被捕获），
  // 每次滚动时重新找「当前滚动量最大的可滚动祖先」，按钮位置也随面板矩形实时计算。
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const update = () => {
      let top = document.scrollingElement?.scrollTop ?? window.scrollY ?? 0;
      let scroller: HTMLElement | null = null;
      let el: HTMLElement | null = root.parentElement;
      while (el) {
        const style = getComputedStyle(el);
        if ((style.overflowY === "auto" || style.overflowY === "scroll") && el.scrollHeight > el.clientHeight + 1) {
          if (el.scrollTop > top) {
            top = el.scrollTop;
            scroller = el;
          }
        }
        el = el.parentElement;
      }
      scrollerRef.current = scroller;
      setShowTop(top > 300);
      // 用「可见滚动区」的矩形来定位，而不是内容根节点：
      // 内容根通常比视口长，按它算会把按钮顶到视口最底部（跑到设置弹窗外面）。
      const vh = window.innerHeight;
      const vw = window.innerWidth;
      const host = scroller ?? root;
      const rect = host.getBoundingClientRect();
      const boundRight = Math.min(rect.right, vw);
      const boundBottom = Math.min(rect.bottom, vh);
      setTopPos({
        right: Math.max(16, vw - boundRight + 16),
        bottom: Math.max(16, vh - boundBottom + 16),
      });
    };

    update();
    document.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    // 面板内容变化（数据加载完、展开收起）后重新量一次
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(update);
      observer.observe(root);
    }
    return () => {
      document.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
      observer?.disconnect();
    };
  }, []);

  const scrollToTop = useCallback(() => {
    const root = rootRef.current;
    // 把所有可滚动祖先一起滚回顶部（不知道哪个才是真正的滚动层）
    let el: HTMLElement | null = root?.parentElement ?? null;
    while (el) {
      const style = getComputedStyle(el);
      if ((style.overflowY === "auto" || style.overflowY === "scroll") && el.scrollTop > 0) {
        el.scrollTo({ top: 0, behavior: "smooth" });
      }
      el = el.parentElement;
    }
    document.scrollingElement?.scrollTo?.({ top: 0, behavior: "smooth" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const toast = useCallback((text: string, err?: boolean) => {
    const id = ++toastSeq.current;
    setToasts((list) => [...list, { id, text, err }]);
    setTimeout(() => setToasts((list) => list.filter((item) => item.id !== id)), 2600);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const data = await callApi<Snapshot>("/state");
      setSnapshot(data);
      setLoadError(null);
    } catch (err) {
      setLoadError(String(err instanceof Error ? err.message : err));
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const mutate = useCallback(async (path: string, body: Record<string, unknown>, done: string) => {
    const busyKey = `${path}:${String(body.source ?? body.id ?? "")}:${String(body.name ?? "")}`;
    setBusy(busyKey);
    try {
      await callApi(path, { method: "POST", headers: MUTATION_HEADERS, body: JSON.stringify(body) });
      toast(done);
      setModal(null);
      await refresh();
    } catch (err) {
      toast(`${t("toastFailed")}: ${err instanceof Error ? err.message : String(err)}`, true);
    } finally {
      setBusy(null);
    }
  }, [refresh, t, toast]);

  /** 切换 DSH Profile 筛选：只改管理器展示状态，不动任何 profile 配置文件。 */
  const applyProfileFilter = useCallback(async (name: string) => {
    try {
      await callApi("/profile-filter", {
        method: "POST", headers: MUTATION_HEADERS,
        body: JSON.stringify({ profiles: name === "all" ? null : [name] }),
      });
      await refresh();
    } catch (err) {
      toast(`${t("toastFailed")}: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  }, [refresh, t, toast]);

  // ---------- DSH 0.3 受管服务器实时状态 ----------
  const { servers: managedServers } = useManagedStatus(ctx);
  const managedByName = useMemo(() => {
    const map = new Map<string, ManagedServerView>();
    for (const view of managedServers) map.set(view.name, view);
    return map;
  }, [managedServers]);
  const manager = managerOf(ctx);

  const probeServer = useCallback(async (name: string) => {
    if (!manager?.probe) { toast(t("runtimeUnavailable"), true); return; }
    setBusy(`probe:${name}`);
    const controller = new AbortController();
    try {
      const result = await manager.probe(name, controller.signal);
      if (result?.ok === true) {
        const count = Array.isArray(result.toolNames) ? result.toolNames.length : 0;
        const ms = Number(result.durationMs ?? 0);
        toast(`${t("toastProbe")} · ${count} ${t("toolsUnit")} · ${ms}ms`);
      } else {
        toast(`${t("toastProbeFailed")}: ${String(result?.message ?? "")}`, true);
      }
    } catch (err) {
      toast(`${t("toastProbeFailed")}: ${err instanceof Error ? err.message : String(err)}`, true);
    } finally {
      setBusy(null);
    }
  }, [manager, t, toast]);

  const restartServer = useCallback(async (name: string) => {
    if (!manager?.restart) { toast(t("runtimeUnavailable"), true); return; }
    setBusy(`restart:${name}`);
    try {
      await manager.restart(name);
      toast(t("toastRestarted"));
    } catch (err) {
      toast(`${t("toastFailed")}: ${err instanceof Error ? err.message : String(err)}`, true);
    } finally {
      setBusy(null);
    }
  }, [manager, t, toast]);

  // ---------- 派生数据 ----------
  const sources = snapshot?.sources ?? [];
  const backups = snapshot?.backups ?? [];
  const warnings = snapshot?.warnings ?? [];

  /** DSH 各 profile 来源（key = dsh-profile-<name>）；面板合并成一个 DSH 分组，靠筛选区分。 */
  const dshProfiles = useMemo(() => sources
    .filter((s) => s.group === "dsh" && s.key.startsWith("dsh-profile-"))
    .map((s) => ({ name: s.key.slice("dsh-profile-".length), active: s.active === true }))
    .sort((a, b) => a.name.localeCompare(b.name)), [sources]);

  /** 持久化的 Profile 筛选；已消失的 profile 直接忽略，全部无效时按「全部」处理。 */
  const profileFilter = useMemo(() => {
    const raw = snapshot?.profileFilter ?? null;
    if (!Array.isArray(raw) || !raw.length) return null;
    const known = new Set(dshProfiles.map((p) => p.name));
    const valid = raw.filter((name) => known.has(name));
    return valid.length ? valid : null;
  }, [snapshot, dshProfiles]);

  /** 只展示有服务器的来源（解析失败的也留着，方便看到错误）；DSH profile 按筛选隐藏。 */
  const visibleSources = useMemo(() => {
    const allowed = profileFilter ? new Set(profileFilter) : null;
    return sources.filter((s) => {
      if (!s.servers.length && !s.error) return false;
      if (allowed && s.group === "dsh" && s.key.startsWith("dsh-profile-")) {
        return allowed.has(s.key.slice("dsh-profile-".length));
      }
      return true;
    });
  }, [sources, profileFilter]);

  /** DSH 组恒排第一（内置 mcp.json 为空时会被过滤，只剩 profile 来源，位置掉到最后）；其余按出现顺序（稳定排序）。 */
  const sortGroups = <T extends { key: string }>(list: T[]): T[] =>
    [...list].sort((a, b) => (a.key === "dsh" ? 0 : 1) - (b.key === "dsh" ? 0 : 1));

  /** 产品归组：同 group 的多个配置文件合成一张卡片。 */
  const groups = useMemo(() => {
    const map = new Map<string, { key: string; label: string; sources: SourceView[] }>();
    for (const source of visibleSources) {
      const key = source.group || source.key;
      let group = map.get(key);
      if (!group) {
        group = { key, label: source.groupLabel || source.label, sources: [] };
        map.set(key, group);
      }
      group.sources.push(source);
    }
    return sortGroups([...map.values()]);
  }, [sources]);

  const allServers = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows: Array<{ source: SourceView; server: ServerView }> = [];
    for (const source of visibleSources) {
      if (nav !== "all" && nav !== "backups" && (source.group || source.key) !== nav) continue;
      for (const server of source.servers) {
        if (statusFilter === "on" && !server.enabled) continue;
        if (statusFilter === "off" && server.enabled) continue;
        if (q && !`${server.name} ${server.summary} ${source.label}`.toLowerCase().includes(q)) continue;
        rows.push({ source, server });
      }
    }
    return rows;
  }, [visibleSources, nav, query, statusFilter]);

  const totals = useMemo(() => {
    let servers = 0;
    let enabled = 0;
    for (const source of visibleSources) {
      servers += source.servers.length;
      enabled += source.servers.filter((s) => s.enabled).length;
    }
    // Agent 数按产品归组计（WorkBuddy 两个配置文件算一个 agent）
    const agentKeys = new Set(visibleSources.map((s) => s.group || s.key));
    return { agents: agentKeys.size, servers, enabled, backups: backups.length };
  }, [visibleSources, backups]);

  const grouped = useMemo(() => {
    const map = new Map<string, { key: string; label: string; sources: SourceView[]; servers: Array<{ source: SourceView; server: ServerView }> }>();
    for (const row of allServers) {
      const groupKey = row.source.group || row.source.key;
      let group = map.get(groupKey);
      if (!group) {
        group = { key: groupKey, label: row.source.groupLabel || row.source.label, sources: [], servers: [] };
        map.set(groupKey, group);
      }
      if (!group.sources.some((s) => s.key === row.source.key)) group.sources.push(row.source);
      group.servers.push(row);
    }
    // 应用面板内手动排序（纯展示层，没排过的按名字，排在已排序项之后）
    const orderMap = snapshot?.order ?? {};
    for (const group of map.values()) {
      const rank = orderMap[group.key];
      if (!Array.isArray(rank) || !rank.length) continue;
      const indexOf = (row: { source: SourceView; server: ServerView }) => {
        const i = rank.indexOf(`${row.source.key}/${row.server.name}`);
        return i < 0 ? Number.MAX_SAFE_INTEGER : i;
      };
      group.servers.sort((a, b) => indexOf(a) - indexOf(b));
    }
    return sortGroups([...map.values()]);
  }, [allServers, snapshot]);

  const knownServerNames = useMemo(() => {
    const names = new Set<string>();
    // 用未筛选的 sources：profile 被隐藏时，其服务器不应掉进「运行时仅此」卡片
    for (const source of sources) {
      if (source.active === false) continue;
      for (const server of source.servers) names.add(server.name);
    }
    return names;
  }, [sources]);
  const runtimeOnly = useMemo(
    () => managedServers.filter((view) => !knownServerNames.has(view.name)),
    [managedServers, knownServerNames],
  );

  // ---------- 渲染 ----------
  const kpiCard = (label: string, value: number, key: string) =>
    h("div", { className: "dmm-kpi", key, title: `${label}: ${value}` },
      h("span", { className: "dmm-kpi-label" }, label),
      h("span", { className: "dmm-kpi-n" }, value));

  /** 拖拽排序：把 draggedKey 移到 targetKey 的位置，顺序存进管理器 state（不改配置文件）。 */
  const applyReorder = useCallback(async (groupKey: string, rows: Array<{ source: SourceView; server: ServerView }>, draggedKey: string, targetKey: string) => {
    const keys = rows.map((row) => `${row.source.key}/${row.server.name}`);
    if (!keys.includes(draggedKey) || !keys.includes(targetKey) || draggedKey === targetKey) return;
    const rest = keys.filter((k) => k !== draggedKey);
    rest.splice(rest.indexOf(targetKey), 0, draggedKey);
    try {
      await callApi("/reorder", { method: "POST", headers: MUTATION_HEADERS, body: JSON.stringify({ group: groupKey, items: rest }) });
      await refresh();
    } catch (err) {
      toast(`${t("toastFailed")}: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  }, [refresh, t, toast]);

  const serverCard = (source: SourceView, server: ServerView, drag: { groupKey: string; rows: Array<{ source: SourceView; server: ServerView }> }) => {
    const busyKey = `:${source.key}:${server.name}`;
    const rowKey = `${source.key}/${server.name}`;
    const isBusy = busy !== null && busy.endsWith(busyKey);
    const transportTone = server.transport === "stdio" ? "gray" : server.transport === "sse" ? "purple" : "blue";
    const live = source.active === false ? undefined : managedByName.get(server.name);
    const meta = statusMeta(live);
    const metaDetail = meta?.key === "statusConnected" ? `${meta.detail ?? "0"} ${t("toolsUnit")}` : meta?.detail;
    const unhealthy = meta?.key === "statusFailed" || meta?.key === "statusReconnecting"
      || meta?.key === "statusCredentials";
    const canSync = sources.some((item) => item.key !== source.key && item.writable);
    return h("div", {
      className: `dmm-server${server.enabled ? "" : " off"}${draggingKey === rowKey ? " dragging" : ""}`,
      key: rowKey,
      draggable: true,
      onDragStart: (e: React.DragEvent) => {
        setDraggingKey(rowKey);
        e.dataTransfer.setData("text/plain", rowKey);
        e.dataTransfer.effectAllowed = "move";
      },
      onDragEnd: () => setDraggingKey(null),
      onDragOver: (e: React.DragEvent) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        const dragged = e.dataTransfer.getData("text/plain") || draggingKey;
        setDraggingKey(null);
        if (dragged) applyReorder(drag.groupKey, drag.rows, dragged, rowKey);
      },
    },
      h("div", { className: "dmm-server-top" },
        h("span", { className: `dmm-tag ${transportTone}` }, h("span", { className: "dots" }), server.transport),
        h("span", { className: "dmm-server-name", title: server.name }, server.name),
        h("button", {
          className: "dmm-switch", role: "switch", "aria-checked": server.enabled,
          disabled: !source.writable || isBusy,
          title: server.enabled ? t("switchDisable") : t("switchEnable"),
          onClick: () => mutate(server.enabled ? "/disable" : "/enable", { source: source.key, name: server.name }, server.enabled ? t("toastDisabled") : t("toastEnabled")),
        })),
      h("div", { className: "dmm-server-cmd", title: server.summary }, server.summary),
      h("div", { className: "dmm-server-foot" },
        h("span", { className: `dmm-tag ${server.enabled ? "green" : "gray"}` }, h("span", { className: "dots" }), server.enabled ? t("enabledTag") : t("disabledTag")),
        meta
          ? h("span", { className: `dmm-tag ${meta.tone}`, title: metaDetail }, h("span", { className: "dots" }), t(meta.key), meta.key === "statusConnected" ? ` · ${meta.detail}` : null)
          : server.managed ? h("span", { className: "dmm-tag blue" }, t("managedTag")) : null,
        h("span", { style: { flex: 1 } }),
        meta ? h("button", {
          className: "dmm-icon-btn", title: t("runtimeProbe"), disabled: busy === `probe:${server.name}`,
          onClick: () => void probeServer(server.name),
        }, icon(ICONS.pulse, 15)) : null,
        unhealthy ? h("button", {
          className: "dmm-icon-btn", title: t("runtimeRestart"), disabled: busy === `restart:${server.name}`,
          onClick: () => void restartServer(server.name),
        }, icon(ICONS.refresh, 15)) : null,
        !server.managed && source.managedRows
          ? h("button", {
              className: "dmm-btn dmm-btn-secondary dmm-btn-sm", title: t("migrateHint"),
              onClick: () => setModal({ type: "migrate", source, names: [server.name] }),
            }, t("migrateOne"))
          : null,
        canSync
          ? h("button", {
              className: "dmm-icon-btn", title: t("transferTitle"),
              onClick: () => setModal({ type: "transfer", source, name: server.name }),
            }, icon(ICONS.sync, 15))
          : null,
        h("button", { className: "dmm-btn dmm-btn-secondary dmm-btn-sm", onClick: () => setModal({ type: "json", name: server.name, spec: server.spec }) }, t("detailJson")),
        h("button", { className: "dmm-btn dmm-btn-secondary dmm-btn-sm", disabled: !source.writable, onClick: () => setModal({ type: "edit", source: source.key, name: server.name, spec: server.spec }) }, t("detailEdit")),
        h("button", { className: "dmm-btn dmm-btn-danger dmm-btn-sm", disabled: !source.writable, onClick: () => setModal({ type: "delete", source: source.key, name: server.name }) }, t("detailDelete"))));
  };

  const sourceSection = (group: { key: string; label: string; sources: SourceView[]; servers: Array<{ source: SourceView; server: ServerView }> }) => {
    const { key, label, sources: groupSources, servers } = group;
    const isCollapsed = collapsed[key] !== false; // 默认收起，显式展开过才是 false
    const primary = groupSources[0];
    const hasError = groupSources.some((s) => s.error);
    const readonly = groupSources.every((s) => !s.writable);
    const toggle = () => setCollapsed((cur) => ({ ...cur, [key]: !isCollapsed }));
    return h("section", { className: "dmm-card", key },
      h("div", {
        className: "dmm-card-head", role: "button", tabIndex: 0, "aria-expanded": !isCollapsed,
        onClick: toggle,
        onKeyDown: (e: React.KeyboardEvent) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            toggle();
          }
        },
      },
        agentIcon(primary.group ? primary.group : primary.key, 34, label),
        h("div", { className: "grow" },
          h("div", { className: "dmm-card-title" }, label),
          h("div", { className: "dmm-card-sub", title: groupSources.map((s) => s.path ?? "").join("\n") },
            groupSources.map((s) => s.path ?? "—").join("  ·  "))),
        hasError ? h("span", { className: "dmm-tag red" }, h("span", { className: "dots" }), t("errorTag")) : null,
        groupSources.some((s) => s.overridden) ? h("span", { className: "dmm-tag yellow" }, t("overriddenTag")) : null,
        readonly ? h("span", { className: "dmm-tag gray" }, t("readonlyTag")) : null,
        primary.key.startsWith("custom-") ? h("span", { className: "dmm-tag cyan" }, t("customTag")) : null,
        primary.discovered ? h("span", { className: "dmm-tag cyan" }, t("autoTag")) : null,
        h("span", { className: "dmm-nav-count" }, servers.length),
        h("button", {
          className: "dmm-icon-btn", title: t("editPath"),
          onClick: (e: React.MouseEvent) => { e.stopPropagation(); setModal({ type: "rootPath", source: primary }); },
        }, icon(ICONS.folder)),
        h("button", {
          className: "dmm-icon-btn",
          title: isCollapsed ? t("expand") : t("collapse"),
          onClick: (e: React.MouseEvent) => { e.stopPropagation(); toggle(); },
        }, h("span", { className: `dmm-chevron${isCollapsed ? " folded" : ""}`, style: { display: "inline-flex" } }, icon(ICONS.chevron)))),
      h("div", { className: `dmm-collapse${isCollapsed ? " closed" : ""}` },
        h("div", { className: "dmm-collapse-inner" },
          servers.length
            ? h("div", { className: "dmm-server-grid" }, servers.map((row) => serverCard(row.source, row.server, { groupKey: key, rows: servers })))
            : h("div", { className: "dmm-empty" }, primary.error ?? t("emptySource")))));
  };

  const runtimeSection = () => runtimeOnly.length
    ? h("section", { className: "dmm-card", key: "runtime-only" },
        h("div", { className: "dmm-card-head" },
          h("div", { className: "grow" },
            h("div", { className: "dmm-card-title" }, t("runtimeSection")),
            h("div", { className: "dmm-card-sub" }, t("runtimeSectionHint"))),
          h("span", { className: "dmm-nav-count" }, runtimeOnly.length)),
        h("div", { className: "dmm-server-grid" }, runtimeOnly.map((view) => {
          const meta = statusMeta(view);
          const detail = meta?.key === "statusConnected"
            ? `${meta.detail ?? "0"} ${t("toolsUnit")}`
            : meta?.detail ?? "";
          const unhealthy = meta?.key === "statusFailed" || meta?.key === "statusReconnecting"
            || meta?.key === "statusCredentials";
          return h("div", { className: "dmm-server", key: view.name },
            h("div", { className: "dmm-server-top" },
              h("span", { className: "dmm-server-name", title: view.name }, view.name),
              meta ? h("span", { className: `dmm-tag ${meta.tone}`, title: detail }, h("span", { className: "dots" }), t(meta.key)) : null),
            h("div", { className: "dmm-server-cmd", title: detail }, detail || t("managedTag")),
            h("div", { className: "dmm-server-foot" },
              h("span", { className: "dmm-tag blue" }, t("managedTag")),
              h("span", { style: { flex: 1 } }),
              meta ? h("button", {
                className: "dmm-icon-btn", title: t("runtimeProbe"),
                onClick: () => void probeServer(view.name),
              }, icon(ICONS.pulse, 15)) : null,
              unhealthy ? h("button", {
                className: "dmm-icon-btn", title: t("runtimeRestart"),
                onClick: () => void restartServer(view.name),
              }, icon(ICONS.refresh, 15)) : null));
        })))
    : null;

  const backupRow = (backup: BackupEntry) =>
    h("div", { className: "dmm-backup-row", key: backup.id },
      h("span", { className: "dmm-tag blue" }, backup.sourceLabel),
      h("div", { className: "grow" },
        h("div", null, `${new Date(backup.createdAt).toLocaleString()} · ${backup.reason}`),
        h("div", { className: "dmm-backup-path", title: backup.targetPath }, backup.targetPath)),
      h("span", { className: "dmm-tag gray" }, `${(backup.size / 1024).toFixed(1)} KB`),
      h("button", { className: "dmm-btn dmm-btn-secondary dmm-btn-sm", onClick: () => setModal({ type: "restore", backup }) }, t("restore")),
      h("button", { className: "dmm-btn dmm-btn-danger dmm-btn-sm", onClick: () => setModal({ type: "deleteBackup", backup }) }, t("deleteBackup")));

  return h("div", { className: "dmm", "data-theme": theme, ref: rootRef },
    h("style", null, BOARD_CSS),
    h("div", { className: "dmm-app" },
      h("div", { className: "dmm-topbar" },
        h("div", { className: "dmm-search" },
          icon(ICONS.search),
          h("input", { value: query, placeholder: t("searchPlaceholder"), onChange: (e: React.ChangeEvent<HTMLInputElement>) => setQuery(e.target.value) })),
        h("select", {
          className: "dmm-select dmm-filter-select", value: statusFilter, title: t("filterStatus"),
          onChange: (e: React.ChangeEvent<HTMLSelectElement>) => setStatusFilter(e.target.value as "all" | "on" | "off"),
        },
          h("option", { value: "all" }, t("statusAll")),
          h("option", { value: "on" }, t("statusOn")),
          h("option", { value: "off" }, t("statusOff"))),
        dshProfiles.length > 1
          ? h("select", {
              className: "dmm-select dmm-filter-select", title: t("filterProfile"),
              value: profileFilter?.length ? profileFilter[0] : "all",
              onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void applyProfileFilter(e.target.value),
            },
              h("option", { value: "all" }, t("profileAll")),
              dshProfiles.map((profile) => h("option", { key: profile.name, value: profile.name },
                `${profile.name}${profile.active ? ` · ${t("profileActive")}` : ""}`)))
          : null,
        h("select", {
          className: "dmm-select dmm-filter-select", value: nav,
          onChange: (e: React.ChangeEvent<HTMLSelectElement>) => setNav(e.target.value),
        },
          h("option", { value: "all" }, t("filterAgentAll")),
          groups.map((g) => h("option", { key: g.key, value: g.key }, `${g.label} (${g.sources.reduce((n, s) => n + s.servers.length, 0)})`)),
          h("option", { value: "backups" }, `${t("navBackups")} (${totals.backups})`)),
        h("button", { className: "dmm-icon-btn", title: t("addSource"), onClick: () => setModal({ type: "customSource" }) }, icon(ICONS.plus)),
        h("div", { className: "grow" }),
        h("button", { className: "dmm-btn dmm-btn-secondary dmm-btn-sm", onClick: () => setModal({ type: "catalog" }) }, icon(ICONS.plug, 13), t("discover")),
        h("button", { className: "dmm-icon-btn", title: t("refresh"), onClick: () => refresh() }, icon(ICONS.refresh)),
        h("button", { className: "dmm-btn dmm-btn-primary", onClick: () => setModal({ type: "edit", source: nav !== "all" && nav !== "backups" ? nav : (sources[0]?.key ?? "") }) },
          icon(ICONS.plus), t("addServer"))),
      h("div", { className: "dmm-page-head" },
        h("div", { className: "grow" },
          h("div", { className: "dmm-page-title" }, t("title")),
          h("div", { className: "dmm-page-sub" },
            h("span", null, t("subtitle")),
            h("span", { className: "dmm-page-meta" },
              PLUGIN_VERSION ? h("span", { className: "dmm-version", title: t("versionHint") }, `v${PLUGIN_VERSION}`) : null,
              h("a", {
                className: "dmm-gh-link", href: REPO_URL, target: "_blank", rel: "noreferrer noopener",
                title: t("githubStarHint"),
              }, GitHubMark(), StarIcon(), t("githubStar"))))),
        h("button", {
          className: "dmm-btn dmm-btn-secondary dmm-btn-sm",
          onClick: () => {
            const allCollapsedNow = grouped.every((g) => collapsed[g.key] !== false);
            setCollapsed((cur) => {
              const next = { ...cur };
              for (const g of grouped) next[g.key] = !allCollapsedNow ? true : false;
              return next;
            });
          },
        }, icon(ICONS.fold, 12), grouped.every((g) => collapsed[g.key] !== false) ? t("expandAll") : t("collapseAll"))),
      warnings.length ? h("div", { className: "dmm-warn" }, warnings.map((w, i) => h("div", { key: i }, w.error))) : null,
      h("div", { className: "dmm-kpi-grid" },
        kpiCard(t("kpiAgents"), totals.agents, "a"),
        kpiCard(t("kpiServers"), totals.servers, "s"),
        kpiCard(t("kpiEnabled"), totals.enabled, "e"),
        kpiCard(t("kpiBackups"), totals.backups, "b")),
      loadError ? h("div", { className: "dmm-card" }, h("div", { className: "dmm-empty" }, `${t("loadFailed")}: ${loadError}`))
        : !snapshot ? h("div", { className: "dmm-card" }, h("div", { className: "dmm-loading" }, t("loading")))
        : nav === "backups"
          ? h("section", { className: "dmm-card" },
              h("div", { className: "dmm-card-head" }, h("div", { className: "dmm-card-title" }, t("navBackups"))),
              backups.length ? h("div", { className: "dmm-backup-list" }, backups.map(backupRow)) : h("div", { className: "dmm-empty" }, t("backupEmpty")))
          : grouped.length || runtimeOnly.length
            ? [...grouped.map(sourceSection), runtimeSection()]
            : h("div", { className: "dmm-card" }, h("div", { className: "dmm-empty" }, t("empty")))),
    // ---------- toast ----------
    toasts.length ? h("div", { className: "dmm-toast-wrap" }, toasts.map((item) => h("div", { key: item.id, className: `dmm-toast${item.err ? " err" : ""}` }, item.text))) : null,
    // ---------- 回到顶部 ----------
    h("button", {
      className: `dmm-totop${showTop ? " show" : ""}`, title: t("backToTop"), onClick: scrollToTop,
      style: { right: topPos.right, bottom: topPos.bottom },
    }, h("span", { style: { display: "inline-flex", transform: "rotate(180deg)" } }, icon(ICONS.chevron, 16))),
    // ---------- 弹窗 ----------
    modal ? renderModal(modal, { t, sources, busy, setModal, mutate, toast, refresh }) : null);
}

// ---------- 弹窗渲染 ----------
function renderModal(
  modal: NonNullable<ModalState>,
  ctx: {
    t: (k: string) => string;
    sources: SourceView[];
    busy: string | null;
    setModal: (m: ModalState) => void;
    mutate: (path: string, body: Record<string, unknown>, done: string) => Promise<void>;
    toast: (text: string, err?: boolean) => void;
    refresh: () => Promise<void>;
  },
) {
  const { t, setModal, mutate } = ctx;
  const close = () => setModal(null);
  const overlay = (children: React.ReactNode, wide = false) =>
    h(ModalShell, { onClose: close, wide }, children);
  const head = (title: string) =>
    h("div", { className: "dmm-modal-head" },
      h("div", { className: "dmm-modal-title" }, title),
      h("button", { className: "dmm-close", onClick: close }, icon(ICONS.close)));

  switch (modal.type) {
    case "json":
      return overlay([
        head(`${modal.name} · JSON`),
        h("div", { className: "dmm-modal-body", key: "b" },
          h("textarea", { className: "dmm-textarea", readOnly: true, style: { minHeight: 260 }, value: JSON.stringify(modal.spec, null, 2) })),
        h("div", { className: "dmm-modal-foot", key: "f" },
          h("button", { className: "dmm-btn dmm-btn-secondary", onClick: close }, t("cancel"))),
      ], true);

    case "delete":
      return overlay([
        head(t("confirmDeleteTitle")),
        h("div", { className: "dmm-modal-body", key: "b" }, h("div", null, `${modal.name} — ${t("confirmDeleteDesc")}`)),
        h("div", { className: "dmm-modal-foot", key: "f" },
          h("button", { className: "dmm-btn dmm-btn-secondary", onClick: close }, t("cancel")),
          h("button", { className: "dmm-btn dmm-btn-danger", onClick: () => mutate("/delete", { source: modal.source, name: modal.name }, t("toastDeleted")) }, t("confirmDelete"))),
      ]);

    case "restore":
      return overlay([
        head(t("confirmRestoreTitle")),
        h("div", { className: "dmm-modal-body", key: "b" },
          h("div", null, `${modal.backup.sourceLabel} · ${new Date(modal.backup.createdAt).toLocaleString()}`),
          h("div", { className: "dmm-backup-path" }, modal.backup.targetPath),
          h("div", null, t("confirmRestoreDesc"))),
        h("div", { className: "dmm-modal-foot", key: "f" },
          h("button", { className: "dmm-btn dmm-btn-secondary", onClick: close }, t("cancel")),
          h("button", { className: "dmm-btn dmm-btn-primary", onClick: () => mutate("/backup-restore", { id: modal.backup.id }, t("toastRestored")) }, t("confirmRestore"))),
      ]);

    case "deleteBackup":
      return overlay([
        head(t("deleteBackup")),
        h("div", { className: "dmm-modal-body", key: "b" },
          h("div", null, `${modal.backup.sourceLabel} · ${new Date(modal.backup.createdAt).toLocaleString()}`),
          h("div", { className: "dmm-backup-path" }, modal.backup.file)),
        h("div", { className: "dmm-modal-foot", key: "f" },
          h("button", { className: "dmm-btn dmm-btn-secondary", onClick: close }, t("cancel")),
          h("button", { className: "dmm-btn dmm-btn-danger", onClick: () => mutate("/backup-delete", { id: modal.backup.id }, t("toastDeleted")) }, t("confirmDelete"))),
      ]);

    case "rootPath":
      return h(RootPathModal, { modal, t, close, mutate, toast: ctx.toast });

    case "customSource":
      return h(CustomSourceModal, { t, close, mutate });

    case "catalog":
      return h(CatalogModal, { t, sources: ctx.sources, refresh: ctx.refresh, toast: ctx.toast, close });

    case "transfer":
      return h(TransferModal, { modal, t, sources: ctx.sources, close, mutate });

    case "migrate":
      return overlay([
        head(t("migrateTitle")),
        h("div", { className: "dmm-modal-body", key: "b" },
          h("div", null, `${modal.names.join(", ")} — ${t("migrateDesc")}`)),
        h("div", { className: "dmm-modal-foot", key: "f" },
          h("button", { className: "dmm-btn dmm-btn-secondary", onClick: close }, t("cancel")),
          h("button", {
            className: "dmm-btn dmm-btn-primary",
            onClick: () => mutate("/migrate", { source: modal.source.key, names: modal.names }, t("toastMigrated")),
          }, t("migrateConfirm"))),
      ]);

    case "edit":
      return h(EditServerModal, { modal, t, sources: ctx.sources, close, mutate });
  }
}

// ---------- 跨 Agent 同步 ----------
function TransferModal(props: {
  modal: { type: "transfer"; source: SourceView; name: string };
  t: (k: string) => string;
  sources: SourceView[];
  close: () => void;
  mutate: (path: string, body: Record<string, unknown>, done: string) => Promise<void>;
}) {
  const { modal, t, sources, close, mutate } = props;
  const [targets, setTargets] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const candidates = sources.filter((source) =>
    source.key !== modal.source.key && source.writable && !source.error);
  const q = search.trim().toLowerCase();
  const filtered = q
    ? candidates.filter((source) => `${source.label} ${source.path ?? ""}`.toLowerCase().includes(q))
    : candidates;
  const toggle = (key: string) => setTargets((list) =>
    list.includes(key) ? list.filter((item) => item !== key) : [...list, key]);
  return h(ModalShell, { onClose: close },
    h("div", { className: "dmm-modal-head" },
      h("div", { className: "dmm-modal-title" }, `${modal.name} · ${t("transferTitle")}`),
      h("button", { className: "dmm-close", onClick: close }, icon(ICONS.close))),
    h("div", { className: "dmm-modal-body" },
      h("div", { className: "dmm-field-hint" }, t("transferHint")),
      h("input", {
        className: "dmm-input", value: search, placeholder: t("transferSearch"),
        onChange: (e: React.ChangeEvent<HTMLInputElement>) => setSearch(e.target.value),
      }),
      h("div", { className: "dmm-transfer-list" },
        filtered.length
          ? filtered.map((source) => h("label", { className: "dmm-transfer-row", key: source.key },
              h("input", {
                type: "checkbox", checked: targets.includes(source.key),
                onChange: () => toggle(source.key),
              }),
              h("span", { className: "grow" },
                h("span", { className: "dmm-transfer-label" }, source.label),
                h("span", { className: "dmm-transfer-path", title: source.path ?? "" }, source.path ?? "—"))))
          : h("div", { className: "dmm-empty" }, t("transferEmpty")))),
    h("div", { className: "dmm-modal-foot" },
      h("button", { className: "dmm-btn dmm-btn-secondary", onClick: close }, t("cancel")),
      h("button", {
        className: "dmm-btn dmm-btn-primary", disabled: targets.length === 0,
        onClick: () => void mutate("/transfer", { from: modal.source.key, names: [modal.name], to: targets }, t("toastTransferred")),
      }, `${t("transferConfirm")}${targets.length ? ` (${targets.length})` : ""}`)));
}

// ---------- 编辑/新增服务器弹窗 ----------
function EditServerModal(props: {
  modal: { type: "edit"; source: string; name?: string; spec?: McpServerSpec };
  t: (k: string) => string;
  sources: SourceView[];
  close: () => void;
  mutate: (path: string, body: Record<string, unknown>, done: string) => Promise<void>;
}) {
  const { modal, t, sources, close, mutate } = props;
  const spec = modal.spec ?? {};
  const [source, setSource] = useState(modal.source);
  const [name, setName] = useState(modal.name ?? "");
  const [mode, setMode] = useState<"form" | "raw">("form");
  const [transport, setTransport] = useState<TransportKind>(spec.url ? (/sse/i.test(spec.url) ? "sse" : "http") : "stdio");
  const [command, setCommand] = useState(spec.command ?? "");
  const [args, setArgs] = useState((spec.args ?? []).join("\n"));
  const [env, setEnv] = useState(Object.entries(spec.env ?? {}).map(([k, v]) => `${k}=${v}`).join("\n"));
  const [url, setUrl] = useState(spec.url ?? "");
  const [headers, setHeaders] = useState(Object.entries(spec.headers ?? {}).map(([k, v]) => `${k}=${v}`).join("\n"));
  const [raw, setRaw] = useState(() => JSON.stringify(spec, null, 2));
  const isEdit = modal.name !== undefined;

  const kvParse = (text: string): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const line of text.split("\n")) {
      const eq = line.indexOf("=");
      if (eq > 0) out[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
    }
    return out;
  };

  const submit = () => {
    const body: Record<string, unknown> = { source, name: name.trim() };
    if (mode === "raw") {
      body.raw = raw;
    } else if (isEdit) {
      // 编辑时以「原始定义」为底，只覆盖表单里改的字段，未识别字段（如 note、type）原样保留
      const merged: Record<string, unknown> = { ...(modal.spec ?? {}) };
      delete merged.command;
      delete merged.args;
      delete merged.env;
      delete merged.url;
      delete merged.headers;
      delete merged.serverUrl;
      if (transport === "stdio") {
        merged.command = command;
        const argList = args.split("\n").map((s) => s.trim()).filter(Boolean);
        if (argList.length) merged.args = argList;
        const envObj = kvParse(env);
        if (Object.keys(envObj).length) merged.env = envObj;
      } else {
        merged.url = url;
        const headerObj = kvParse(headers);
        if (Object.keys(headerObj).length) merged.headers = headerObj;
      }
      body.raw = JSON.stringify(merged);
    } else if (transport === "stdio") {
      body.transport = "stdio";
      body.command = command;
      body.args = args.split("\n").map((s) => s.trim()).filter(Boolean);
      const envObj = kvParse(env);
      if (Object.keys(envObj).length) body.env = envObj;
    } else {
      body.transport = transport;
      body.url = url;
      const headerObj = kvParse(headers);
      if (Object.keys(headerObj).length) body.headers = headerObj;
    }
    mutate("/upsert", body, t("toastSaved"));
  };

  return h(ModalShell, { onClose: close },
      h("div", { className: "dmm-modal-head" },
        h("div", { className: "dmm-modal-title" }, isEdit ? t("modalEditTitle") : t("modalAddTitle")),
        h("div", { className: "dmm-segmented" },
          h("button", { "aria-selected": mode === "form", onClick: () => setMode("form") }, t("modeForm")),
          h("button", { "aria-selected": mode === "raw", onClick: () => setMode("raw") }, t("modeRaw"))),
        h("button", { className: "dmm-close", onClick: close }, icon(ICONS.close))),
      h("div", { className: "dmm-modal-body" },
        h("div", { className: "dmm-field" },
          h("label", { className: "dmm-field-label" }, t("fieldSource")),
          h("select", { className: "dmm-select", value: source, disabled: isEdit, onChange: (e: React.ChangeEvent<HTMLSelectElement>) => setSource(e.target.value) },
            sources.filter((s) => s.writable).map((s) => h("option", { key: s.key, value: s.key }, s.label)))),
        h("div", { className: "dmm-field" },
          h("label", { className: "dmm-field-label" }, t("fieldName")),
          h("input", { className: "dmm-input", value: name, disabled: isEdit, placeholder: "my-mcp-server", onChange: (e: React.ChangeEvent<HTMLInputElement>) => setName(e.target.value) })),
        mode === "form"
          ? [
              h("div", { className: "dmm-field", key: "tr" },
                h("label", { className: "dmm-field-label" }, t("fieldTransport")),
                h("div", { className: "dmm-segmented" },
                  (["stdio", "http", "sse"] as const).map((kind) =>
                    h("button", { key: kind, "aria-selected": transport === kind, onClick: () => setTransport(kind) }, kind)))),
              transport === "stdio"
                ? [
                    h("div", { className: "dmm-field", key: "cmd" },
                      h("label", { className: "dmm-field-label" }, t("fieldCommand")),
                      h("input", { className: "dmm-input", value: command, placeholder: "npx", onChange: (e: React.ChangeEvent<HTMLInputElement>) => setCommand(e.target.value) })),
                    h("div", { className: "dmm-field", key: "args" },
                      h("label", { className: "dmm-field-label" }, t("fieldArgs")),
                      h("textarea", { className: "dmm-textarea", style: { minHeight: 72 }, value: args, placeholder: "-y\n@modelcontextprotocol/server-filesystem", onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => setArgs(e.target.value) })),
                    h("div", { className: "dmm-field", key: "env" },
                      h("label", { className: "dmm-field-label" }, t("fieldEnv")),
                      h("textarea", { className: "dmm-textarea", style: { minHeight: 72 }, value: env, onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => setEnv(e.target.value) })),
                  ]
                : [
                    h("div", { className: "dmm-field", key: "url" },
                      h("label", { className: "dmm-field-label" }, t("fieldUrl")),
                      h("input", { className: "dmm-input", value: url, placeholder: "https://example.com/mcp", onChange: (e: React.ChangeEvent<HTMLInputElement>) => setUrl(e.target.value) })),
                    h("div", { className: "dmm-field", key: "hd" },
                      h("label", { className: "dmm-field-label" }, t("fieldHeaders")),
                      h("textarea", { className: "dmm-textarea", style: { minHeight: 72 }, value: headers, placeholder: "Authorization=Bearer …", onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => setHeaders(e.target.value) })),
                  ],
            ]
          : h("div", { className: "dmm-field" },
              h("label", { className: "dmm-field-label" }, t("fieldRaw")),
              h("textarea", { className: "dmm-textarea", style: { minHeight: 240 }, value: raw, onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => setRaw(e.target.value) }))),
      h("div", { className: "dmm-modal-foot" },
        h("button", { className: "dmm-btn dmm-btn-secondary", onClick: close }, t("cancel")),
        h("button", { className: "dmm-btn dmm-btn-primary", onClick: submit }, t("save"))));
}

// ---------- 改路径弹窗 ----------
function RootPathModal(props: {
  modal: { type: "rootPath"; source: SourceView };
  t: (k: string) => string;
  close: () => void;
  mutate: (path: string, body: Record<string, unknown>, done: string) => Promise<void>;
  toast: (text: string, err?: boolean) => void;
}) {
  const { modal, t, close, mutate, toast } = props;
  const [path, setPath] = useState(modal.source.path ?? "");
  return h(ModalShell, { onClose: close },
      h("div", { className: "dmm-modal-head" },
        h("div", { className: "dmm-modal-title" }, `${t("rootPathTitle")} · ${modal.source.label}`),
        h("button", { className: "dmm-close", onClick: close }, icon(ICONS.close))),
      h("div", { className: "dmm-modal-body" },
        h("div", { className: "dmm-field" },
          h("label", { className: "dmm-field-label" }, t("configPath")),
          h("input", { className: "dmm-input", value: path, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setPath(e.target.value) }),
          h("div", { className: "dmm-field-hint" }, modal.source.path ?? ""))),
      h("div", { className: "dmm-modal-foot" },
        h("button", {
          className: "dmm-btn dmm-btn-secondary", style: { marginRight: "auto" },
          onClick: () => callApi("/open-folder", { method: "POST", headers: MUTATION_HEADERS, body: JSON.stringify({ source: modal.source.key }) })
            .catch((err) => toast(`${t("toastFailed")}: ${err instanceof Error ? err.message : String(err)}`, true)),
        }, icon(ICONS.folder, 13), t("openFolder")),
        modal.source.overridden
          ? h("button", { className: "dmm-btn dmm-btn-secondary", onClick: () => mutate("/root-path", { key: modal.source.key, path: null }, t("toastSaved")) }, t("rootPathReset"))
          : null,
        h("button", { className: "dmm-btn dmm-btn-secondary", onClick: close }, t("cancel")),
        h("button", { className: "dmm-btn dmm-btn-primary", onClick: () => mutate("/root-path", { key: modal.source.key, path }, t("toastSaved")) }, t("rootPathSave"))));
}

// ---------- 自定义来源弹窗 ----------
function CustomSourceModal(props: {
  t: (k: string) => string;
  close: () => void;
  mutate: (path: string, body: Record<string, unknown>, done: string) => Promise<void>;
}) {
  const { t, close, mutate } = props;
  const [path, setPath] = useState("");
  const [label, setLabel] = useState("");
  return h(ModalShell, { onClose: close },
      h("div", { className: "dmm-modal-head" },
        h("div", { className: "dmm-modal-title" }, t("customSourceTitle")),
        h("button", { className: "dmm-close", onClick: close }, icon(ICONS.close))),
      h("div", { className: "dmm-modal-body" },
        h("div", { className: "dmm-field" },
          h("label", { className: "dmm-field-label" }, t("customSourcePath")),
          h("input", { className: "dmm-input", value: path, placeholder: "C:\\Users\\you\\tool\\mcp.json", onChange: (e: React.ChangeEvent<HTMLInputElement>) => setPath(e.target.value) })),
        h("div", { className: "dmm-field" },
          h("label", { className: "dmm-field-label" }, t("customSourceLabel")),
          h("input", { className: "dmm-input", value: label, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setLabel(e.target.value) }))),
      h("div", { className: "dmm-modal-foot" },
        h("button", { className: "dmm-btn dmm-btn-secondary", onClick: close }, t("cancel")),
        h("button", { className: "dmm-btn dmm-btn-primary", onClick: () => mutate("/custom-source-add", { path, label }, t("toastSaved")) }, t("save"))));
}

// ---------- 连接器目录（modelcontextprotocol/servers + MCP Registry） ----------

function CatalogModal(props: {
  t: (k: string) => string;
  sources: SourceView[];
  refresh: () => Promise<void>;
  toast: (text: string, err?: boolean) => void;
  close: () => void;
}) {
  const { t, sources, refresh, toast, close } = props;
  const isZh = t("title") === ZH.title;
  type Tab = "registry" | "mcpso" | "qoder" | "trae" | "workbuddy";
  interface RankingsPayload { items: RankingEntry[]; fetchedAt: string; stale: boolean; source: string; error?: string }
  interface WorkBuddyStatus { available: boolean; count: number; installable: number }
  interface WorkBuddyCatalog extends WorkBuddyStatus { items: CatalogEntry[]; fetchedAt: string }
  interface QoderCatalogPayload { items: CatalogEntry[]; fetchedAt: string; stale: boolean; source: string; error?: string }
  interface TraeCatalogPayload { items: CatalogEntry[]; fetchedAt: string; stale: boolean; source: string; error?: string }
  interface Reachability { registry: boolean; mcpso: boolean; checkedAt: string }

  const [tab, setTab] = useState<Tab>("registry");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CatalogEntry[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [installEntry, setInstallEntry] = useState<CatalogEntry | null>(null);
  const [detailEntry, setDetailEntry] = useState<CatalogEntry | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);
  const [rankings, setRankings] = useState<RankingsPayload | null>(null);
  const [rankLoading, setRankLoading] = useState(false);
  const [rankError, setRankError] = useState<string | null>(null);
  const [rankQuery, setRankQuery] = useState("");
  const [wbStatus, setWbStatus] = useState<WorkBuddyStatus | null>(null);
  const [workbuddy, setWorkbuddy] = useState<WorkBuddyCatalog | null>(null);
  const [wbLoading, setWbLoading] = useState(false);
  const [wbError, setWbError] = useState<string | null>(null);
  const [wbQuery, setWbQuery] = useState("");
  const [qoder, setQoder] = useState<QoderCatalogPayload | null>(null);
  const [qLoading, setQLoading] = useState(false);
  const [qError, setQError] = useState<string | null>(null);
  const [qQuery, setQQuery] = useState("");
  const [qDetailLoading, setQDetailLoading] = useState<string | null>(null);
  const [trae, setTrae] = useState<TraeCatalogPayload | null>(null);
  const [trLoading, setTrLoading] = useState(false);
  const [trError, setTrError] = useState<string | null>(null);
  const [trQuery, setTrQuery] = useState("");
  const [rankDetailLoading, setRankDetailLoading] = useState<string | null>(null);
  interface RankingDetailPayload {
    id: string; url: string; title?: string; description?: string; repository?: string;
    installable: boolean; command?: string; args?: string[]; env?: Record<string, string>;
    serverUrl?: string; headers?: Record<string, string>; fields?: CatalogField[];
    extra?: Record<string, unknown>; warning?: string; error?: string; stale?: boolean;
  }

  const runSearch = useCallback(async (keyword: string, cursor?: string) => {
    if (cursor) setLoadingMore(true);
    else setLoading(true);
    setError(null);
    try {
      const payload = await callApi<{ items?: CatalogEntry[]; nextCursor?: string } | CatalogEntry[]>(
        `/catalog/search?q=${encodeURIComponent(keyword)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
      );
      // 兼容旧版 host（直接返回数组）：升级后必须整应用重启，旧 host 没有分页字段
      const items = Array.isArray(payload) ? payload : payload.items;
      if (!Array.isArray(items)) throw new Error("catalog search returned an unexpected shape — restart DSH to reload the host routes");
      setResults((current) => cursor && current ? [...current, ...items] : items);
      setNextCursor(Array.isArray(payload) ? undefined : payload.nextCursor);
    } catch (caught) {
      setError(`${t("catalogFailed")}: ${caught instanceof Error ? caught.message : String(caught)}`);
    } finally {
      setLoading(false);
      setLoadingMore(false);
      setSearched(true);
    }
  }, [t]);

  const [reach, setReach] = useState<Reachability | null>(null);
  // 探测结果回来之前按不可用处理：宁可晚出现，也不先渲染再隐藏
  const registryAvailable = reach?.registry === true;
  const mcpsoAvailable = reach?.mcpso === true;

  useEffect(() => {
    let alive = true;
    callApi<Reachability>("/catalog/reachability")
      .then((status) => { if (alive) setReach(status); })
      // 探测接口本身失败时按「可用」处理，避免误隐藏
      .catch(() => { if (alive) setReach({ registry: true, mcpso: true, checkedAt: "" }); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (tab === "registry" && registryAvailable && !searched && !loading) void runSearch("");
  }, [tab, registryAvailable, searched, loading, runSearch]);

  // WorkBuddy 没装时来源目录不存在，面板里直接不出现这个 Tab
  useEffect(() => {
    let alive = true;
    callApi<WorkBuddyStatus>("/catalog/workbuddy/status")
      .then((status) => { if (alive) setWbStatus(status); })
      .catch(() => { if (alive) setWbStatus({ available: false, count: 0, installable: 0 }); });
    return () => { alive = false; };
  }, []);

  // 当前 Tab 断网被隐藏后，自动切到还能用的来源
  useEffect(() => {
    if (!reach) return;
    if (tab === "registry" && !reach.registry) setTab(wbStatus?.available ? "workbuddy" : "trae");
    else if (tab === "mcpso" && !reach.mcpso) setTab(wbStatus?.available ? "workbuddy" : "trae");
  }, [reach, tab, wbStatus]);

  const loadRankings = useCallback(async () => {
    setRankLoading(true);
    setRankError(null);
    try {
      setRankings(await callApi<RankingsPayload>("/catalog/rankings"));
    } catch (caught) {
      setRankError(`${t("catalogMcpsoFailed")}: ${caught instanceof Error ? caught.message : String(caught)}`);
    } finally {
      setRankLoading(false);
    }
  }, [t]);

  const loadWorkbuddy = useCallback(async () => {
    setWbLoading(true);
    setWbError(null);
    try {
      setWorkbuddy(await callApi<WorkBuddyCatalog>("/catalog/workbuddy"));
    } catch (caught) {
      setWbError(`${t("catalogWorkbuddyFailed")}: ${caught instanceof Error ? caught.message : String(caught)}`);
    } finally {
      setWbLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (tab === "mcpso" && mcpsoAvailable && !rankings && !rankLoading && !rankError) void loadRankings();
  }, [tab, mcpsoAvailable, rankings, rankLoading, rankError, loadRankings]);

  useEffect(() => {
    if (tab === "workbuddy" && wbStatus?.available && !workbuddy && !wbLoading && !wbError) void loadWorkbuddy();
  }, [tab, wbStatus, workbuddy, wbLoading, wbError, loadWorkbuddy]);

  const loadQoder = useCallback(async () => {
    setQLoading(true);
    setQError(null);
    try {
      setQoder(await callApi<QoderCatalogPayload>("/catalog/qoder"));
    } catch (caught) {
      setQError(`${t("catalogQoderFailed")}: ${caught instanceof Error ? caught.message : String(caught)}`);
    } finally {
      setQLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (tab === "qoder" && !qoder && !qLoading && !qError) void loadQoder();
  }, [tab, qoder, qLoading, qError, loadQoder]);

  const loadTrae = useCallback(async () => {
    setTrLoading(true);
    setTrError(null);
    try {
      setTrae(await callApi<TraeCatalogPayload>("/catalog/trae"));
    } catch (caught) {
      setTrError(`${t("catalogTraeFailed")}: ${caught instanceof Error ? caught.message : String(caught)}`);
    } finally {
      setTrLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (tab === "trae" && !trae && !trLoading && !trError) void loadTrae();
  }, [tab, trae, trLoading, trError, loadTrae]);

  // Qoder 市场条目的安装配置在详情接口里；点「详情/安装」时按需抓取后再决定能否直接写回
  const openQoderDetail = useCallback(async (item: CatalogEntry, mode: "detail" | "install") => {
    const remoteId = item.remoteId ?? item.id;
    setQDetailLoading(remoteId);
    try {
      const detail = await callApi<CatalogEntry>(`/catalog/qoder/detail?id=${encodeURIComponent(remoteId)}`);
      const target = sources.some((source) => source.key === "qodercn")
        ? "qodercn"
        : sources.some((source) => source.key === "qoder")
          ? "qoder"
          : undefined;
      const entry: CatalogEntry = {
        ...item,
        ...detail,
        id: item.id,
        remoteId,
        title: detail.title || item.title,
        titleEn: detail.titleEn || item.titleEn,
        descriptionZh: detail.descriptionZh ?? item.descriptionZh,
        iconUrl: item.iconUrl ?? detail.iconUrl,
        installTarget: detail.installable === false ? undefined : target,
      };
      if (mode === "install" && entry.installable !== false) setInstallEntry(entry);
      else setDetailEntry(entry);
    } catch (caught) {
      toast(`${t("catalogQoderDetailFailed")}: ${caught instanceof Error ? caught.message : String(caught)}`, true);
    } finally {
      setQDetailLoading(null);
    }
  }, [sources, t, toast]);

  const openRankingDetail = useCallback(async (item: RankingEntry, mode: "detail" | "install") => {
    setRankDetailLoading(item.id);
    try {
      const detail = await callApi<RankingDetailPayload>(`/catalog/ranking-detail?slug=${encodeURIComponent(item.id)}`);
      const entry: CatalogEntry = {
        id: detail.id || item.id,
        title: detail.title ?? item.title,
        description: detail.description ?? item.description ?? "",
        descriptionZh: detail.description ?? item.description,
        source: "mcpso",
        transport: detail.serverUrl ? "http" : "stdio",
        command: detail.command,
        args: detail.args,
        env: detail.env,
        url: detail.serverUrl,
        headers: detail.headers,
        fields: detail.fields ?? [],
        extra: detail.extra,
        repository: detail.repository,
        websiteUrl: item.url,
        installable: detail.installable,
        warning: detail.installable ? detail.warning : t("catalogRankNoConfig"),
        tags: ["mcp.so"],
      };
      if (mode === "install" && entry.installable !== false) setInstallEntry(entry);
      else setDetailEntry(entry);
    } catch (caught) {
      toast(`${t("catalogRankDetailFailed")}: ${caught instanceof Error ? caught.message : String(caught)}`, true);
    } finally {
      setRankDetailLoading(null);
    }
  }, [t, toast]);

  const installationsOf = (entry: CatalogEntry) =>
    sources.flatMap((source) =>
      source.servers
        .filter((server) => matchesCatalogEntry(entry, server.name, server.spec))
        .map((server) => ({ source, server })),
    );

  const toggleOne = async (source: SourceView, server: ServerView) => {
    const key = `toggle:${source.key}/${server.name}`;
    setBusy(key);
    try {
      await callApi(server.enabled ? "/disable" : "/enable", {
        method: "POST", headers: MUTATION_HEADERS,
        body: JSON.stringify({ source: source.key, name: server.name }),
      });
      await refresh();
    } catch (caught) {
      toast(`${t("toastFailed")}: ${caught instanceof Error ? caught.message : String(caught)}`, true);
    } finally {
      setBusy(null);
    }
  };

  const uninstallOne = async (source: SourceView, server: ServerView) => {
    const key = `delete:${source.key}/${server.name}`;
    setBusy(key);
    try {
      await callApi("/delete", {
        method: "POST", headers: MUTATION_HEADERS,
        body: JSON.stringify({ source: source.key, name: server.name }),
      });
      toast(t("catalogUninstallDone"));
      setConfirm(null);
      await refresh();
    } catch (caught) {
      toast(`${t("toastFailed")}: ${caught instanceof Error ? caught.message : String(caught)}`, true);
    } finally {
      setBusy(null);
    }
  };

  if (installEntry) {
    return h(CatalogInstallView, {
      entry: installEntry, t, sources, toast, refresh, isZh,
      onBack: () => setInstallEntry(null), close,
    });
  }

  if (detailEntry) {
    return h(CatalogDetailView, {
      entry: detailEntry, t, isZh, close,
      installed: installationsOf(detailEntry),
      onBack: () => setDetailEntry(null),
      onInstall: () => { setDetailEntry(null); setInstallEntry(detailEntry); },
    });
  }

  // 加载态骨架屏：占位卡片撑住弹层内容，失败时才换成错误提示
  const skeletonList = (ariaLabel: string, count = 6) =>
    h("div", { className: "dmm-catalog-list", role: "status", "aria-label": ariaLabel },
      Array.from({ length: count }, (_, index) =>
        h("div", { className: "dmm-catalog-card", key: `skel${index}`, "aria-hidden": true },
          h("span", { className: "dmm-skel dmm-skel-icon" }),
          h("div", { className: "dmm-catalog-main" },
            h("div", { className: "dmm-skel dmm-skel-line", style: { width: "38%" } }),
            h("div", { className: "dmm-skel dmm-skel-line", style: { width: "86%", marginTop: 10 } }),
            h("div", { className: "dmm-skel dmm-skel-line", style: { width: "58%", marginTop: 6 } })))));

  const card = (entry: CatalogEntry, handlers?: {
    onDetail?: () => void;
    onInstall?: () => void;
    busy?: boolean;
  }) => {
    const installed = installationsOf(entry);
    const displayTitle = isZh ? entry.title : entry.titleEn ?? entry.title;
    const iconSrc = entry.iconUrl
      ? (/^(https?:|data:)/i.test(entry.iconUrl) ? entry.iconUrl : resolveApiUrl(entry.iconUrl))
      : null;
    return h("div", { className: "dmm-catalog-card", key: entry.id },
      iconSrc
        ? h("span", { className: "dmm-catalog-icon", key: "icon" },
            h("span", { className: "dmm-catalog-icon-fallback", "aria-hidden": true }, displayTitle.trim().slice(0, 1).toUpperCase() || "?"),
            h("img", {
              src: iconSrc, alt: "", loading: "lazy",
              onError: (event: React.SyntheticEvent<HTMLImageElement>) => { event.currentTarget.style.display = "none"; },
            }))
        : null,
      h("div", { className: "dmm-catalog-main" },
        h("div", { className: "dmm-catalog-title" },
          displayTitle,
          h("span", { className: "dmm-tag gray" }, entry.transport),
          entry.source === "official"
            ? h("span", { className: "dmm-tag blue" }, t("catalogOfficial"))
            : entry.source === "registry"
              ? h("span", { className: "dmm-tag cyan" }, t("catalogRegistry"))
              : entry.source === "mcpso"
                ? h("span", { className: "dmm-tag accent" }, t("catalogMcpso"))
                : entry.source === "qoder"
                  ? h("span", { className: "dmm-tag purple" }, t("catalogQoder"))
                  : entry.source === "trae"
                    ? h("span", { className: "dmm-tag cyan" }, t("catalogTrae"))
                    : h("span", { className: "dmm-tag purple" }, t("catalogWorkbuddy")),
          entry.installable === false
            ? h("span", { className: "dmm-tag yellow" }, entry.source === "workbuddy" ? t("catalogCliOnly") : t("catalogBrowseOnly"))
            : null,
          installed.length ? h("span", { className: "dmm-tag green" }, `${t("catalogInstalled")} ${installed.length}`) : null),
        h("div", { className: "dmm-catalog-desc" }, isZh ? (entry.descriptionZh ?? entry.description) : entry.description),
        entry.packageId || entry.repository
          ? h("div", { className: "dmm-catalog-meta" },
              entry.packageId ? h("code", null, entry.packageId) : null,
              entry.repository
                ? h("a", {
                    className: "dmm-link", href: entry.repository, target: "_blank", rel: "noreferrer noopener",
                    onClick: (e: React.MouseEvent) => e.stopPropagation(),
                  }, t("catalogRepository"))
                : null)
          : null,
        entry.warning && entry.source !== "official" ? h("div", { className: "dmm-catalog-warn" }, entry.warning) : null,
        installed.length
          ? h("div", { className: "dmm-catalog-installs" }, installed.map(({ source, server }) => {
            const rowKey = `${source.key}/${server.name}`;
            return h("div", { className: "dmm-catalog-install", key: rowKey },
              h("span", { className: "dmm-tag " + (server.enabled ? "green" : "gray") }, source.label),
              h("span", { className: "grow dmm-catalog-install-name" }, `${server.name} · ${server.enabled ? t("enabledTag") : t("disabledTag")}`),
              h("button", {
                className: "dmm-btn dmm-btn-secondary dmm-btn-sm",
                disabled: busy === `toggle:${rowKey}`,
                onClick: () => void toggleOne(source, server),
              }, server.enabled ? t("switchDisable") : t("switchEnable")),
              confirm === rowKey
                ? h("button", {
                    className: "dmm-btn dmm-btn-danger dmm-btn-sm",
                    disabled: busy === `delete:${rowKey}`,
                    onClick: () => void uninstallOne(source, server),
                  }, t("catalogConfirmUninstall"))
                : h("button", {
                    className: "dmm-btn dmm-btn-secondary dmm-btn-sm",
                    onClick: () => setConfirm(rowKey),
                  }, t("catalogUninstall")));
          }))
          : null),
      h("div", { className: "dmm-catalog-actions" },
        h("button", {
          className: "dmm-btn dmm-btn-secondary dmm-btn-sm",
          disabled: handlers?.busy === true,
          onClick: handlers?.onDetail ?? (() => setDetailEntry(entry)),
        }, t("catalogDetails")),
        entry.installable === false
          ? null
          : h("button", {
              className: "dmm-btn dmm-btn-primary dmm-btn-sm",
              disabled: handlers?.busy === true,
              onClick: handlers?.onInstall ?? (() => setInstallEntry(entry)),
            }, handlers?.busy === true ? t("catalogQoderDetailLoading") : t("catalogInstall"))));
  };

  const rankCard = (item: RankingEntry) =>
    h("div", { className: "dmm-rank-card", key: item.id },
      h("span", { className: "dmm-rank-no" }, String(item.rank)),
      h("div", { className: "dmm-catalog-main" },
        h("div", { className: "dmm-catalog-title" },
          item.title,
          item.author ? h("span", { className: "dmm-rank-author" }, item.author) : null),
        item.description ? h("div", { className: "dmm-catalog-desc" }, item.description) : null,
        h("div", { className: "dmm-rank-metrics" },
          item.monthlySearches ? h("span", { className: "dmm-tag gray" }, `${t("catalogRankMonthly")} ${item.monthlySearches}`) : null,
          item.stars ? h("span", { className: "dmm-tag yellow" }, `★ ${item.stars}`) : null,
          item.score ? h("span", { className: "dmm-tag blue" }, `${t("catalogRankScore")} ${item.score}`) : null,
          h("a", {
            className: "dmm-link", href: item.url, target: "_blank", rel: "noreferrer noopener",
            onClick: (e: React.MouseEvent) => e.stopPropagation(),
          }, t("catalogOpenOnMcpso")))),
      h("div", { className: "dmm-catalog-actions" },
        h("button", {
          className: "dmm-btn dmm-btn-secondary dmm-btn-sm",
          disabled: rankDetailLoading === item.id,
          onClick: () => void openRankingDetail(item, "detail"),
        }, rankDetailLoading === item.id ? t("catalogRankDetailLoading") : t("catalogDetails")),
        h("button", {
          className: "dmm-btn dmm-btn-primary dmm-btn-sm",
          disabled: rankDetailLoading === item.id,
          onClick: () => void openRankingDetail(item, "install"),
        }, t("catalogInstall"))));

  const registryList = results ?? [];
  const rankFilter = rankQuery.trim().toLowerCase();
  const rankList = (rankings?.items ?? []).filter((item) =>
    !rankFilter || `${item.title} ${item.author ?? ""} ${item.description ?? ""}`.toLowerCase().includes(rankFilter));
  const wbFilter = wbQuery.trim().toLowerCase();
  const wbList = (workbuddy?.items ?? []).filter((item) =>
    !wbFilter || `${item.title} ${item.titleEn ?? ""} ${item.description} ${item.descriptionZh ?? ""} ${(item.examples ?? []).join(" ")}`
      .toLowerCase().includes(wbFilter));
  const qFilter = qQuery.trim().toLowerCase();
  const qList = (qoder?.items ?? []).filter((item) =>
    !qFilter || `${item.title} ${item.titleEn ?? ""} ${item.description} ${item.descriptionZh ?? ""} ${(item.tags ?? []).join(" ")}`
      .toLowerCase().includes(qFilter));
  const trFilter = trQuery.trim().toLowerCase();
  const trList = (trae?.items ?? []).filter((item) =>
    !trFilter || `${item.title} ${item.titleEn ?? ""} ${item.description} ${item.packageId ?? ""} ${(item.tags ?? []).join(" ")}`
      .toLowerCase().includes(trFilter));

  const tabButton = (key: Tab, label: string) =>
    h("button", { key, "aria-selected": tab === key, onClick: () => setTab(key) }, label);

  const sourceLabel =
    tab === "registry" ? "MCP Registry"
      : tab === "mcpso" ? "mcp.so"
        : tab === "qoder" ? "Qoder"
          : tab === "trae" ? "TraeWork"
            : "WorkBuddy";

  // 断网兜底：在线来源都失败且本机没有 WorkBuddy 时，才露出内置的 7 个参考实现
  const showOfflineFallback = !wbStatus?.available && (
    (tab === "registry" && Boolean(error) && registryList.length === 0) ||
    (tab === "mcpso" && Boolean(rankError) && !(rankings?.items?.length)) ||
    (tab === "qoder" && Boolean(qError) && !(qoder?.items?.length)) ||
    (tab === "trae" && Boolean(trError) && !(trae?.items?.length))
  );

  return h(ModalShell, { onClose: close, wide: true, fixedHeight: true },
    h("div", { className: "dmm-modal-head" },
      h("div", { className: "dmm-modal-title" }, t("catalogTitle")),
      h("div", { className: "dmm-segmented" },
        registryAvailable ? tabButton("registry", t("catalogRegistry")) : null,
        mcpsoAvailable ? tabButton("mcpso", t("catalogMcpso")) : null,
        wbStatus?.available ? tabButton("workbuddy", t("catalogWorkbuddy")) : null,
        tabButton("qoder", t("catalogQoder")),
        tabButton("trae", t("catalogTrae"))),
      h("button", { className: "dmm-close", onClick: close }, icon(ICONS.close))),
    h("div", { className: "dmm-modal-body" },
      h("div", { className: "dmm-catalog-subtitle" }, t("catalogSubtitle")),
      !reach ? h("div", { key: "probe" }, skeletonList(t("catalogLoading"))) : null,
      reach && (!reach.registry || !reach.mcpso)
        ? h("div", { className: "dmm-field-hint", style: { marginBottom: 6 } }, t("catalogOfflineHidden"))
        : null,

      tab === "registry" && registryAvailable ? [
        h("div", { className: "dmm-catalog-search", key: "search" },
          h("input", {
            className: "dmm-input", value: query, placeholder: t("catalogSearchPlaceholder"),
            onChange: (e: React.ChangeEvent<HTMLInputElement>) => setQuery(e.target.value),
            onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter") void runSearch(query); },
          }),
          h("button", { className: "dmm-btn dmm-btn-secondary", onClick: () => void runSearch(query) }, icon(ICONS.search, 13), t("catalogSearch"))),
        h("div", { className: "dmm-field-hint", key: "hint" }, t("catalogRegistryHint")),
        !searched && !loading ? h("div", { className: "dmm-empty", key: "emptyq" }, t("catalogEmptyQuery")) : null,
        loading && registryList.length === 0 ? h("div", { key: "loading" }, skeletonList(t("catalogLoading"))) : null,
        error ? h("div", { className: "dmm-warn", key: "error" }, error) : null,
        !loading && !error && searched && registryList.length === 0
          ? h("div", { className: "dmm-empty", key: "nores" }, t("catalogNoResults"))
          : null,
        h("div", { className: "dmm-catalog-list", key: "list" }, registryList.map((entry) => card(entry))),
        registryList.length
          ? h("div", { className: "dmm-catalog-more", key: "more" },
              h("span", { className: "dmm-field-hint" }, `${t("catalogLoaded")} ${registryList.length}`),
              nextCursor
                ? h("button", {
                    className: "dmm-btn dmm-btn-secondary dmm-btn-sm",
                    disabled: loadingMore,
                    onClick: () => void runSearch(query, nextCursor),
                  }, loadingMore ? t("catalogLoading") : t("catalogLoadMore"))
                : null)
          : null,
      ] : null,

      tab === "mcpso" && mcpsoAvailable ? [
        h("div", { className: "dmm-field-hint", key: "hint" }, t("catalogMcpsoHint")),
        h("div", { className: "dmm-catalog-search", key: "filter", style: { marginTop: 8 } },
          h("input", {
            className: "dmm-input", value: rankQuery, placeholder: `${t("catalogFilter")}…`,
            onChange: (e: React.ChangeEvent<HTMLInputElement>) => setRankQuery(e.target.value),
          })),
        rankLoading && !rankings ? h("div", { key: "loading" }, skeletonList(t("catalogMcpsoLoading"))) : null,
        rankError && !rankings
          ? h("div", { key: "error" },
              h("div", { className: "dmm-warn" }, rankError),
              h("button", { className: "dmm-btn dmm-btn-secondary dmm-btn-sm", style: { marginTop: 6 }, onClick: () => void loadRankings() }, t("catalogRetry")))
          : null,
        rankings?.stale
          ? h("div", { className: "dmm-warn", key: "stale" },
              `${t("catalogMcpsoStale")}${rankings.error ? `（${rankings.error}）` : ""} · ${t("catalogMcpsoFetched")} ${new Date(rankings.fetchedAt).toLocaleString()}`)
          : null,
        rankings
          ? h("div", { className: "dmm-field-hint", key: "fetched" },
              `${t("catalogMcpsoFetched")} ${new Date(rankings.fetchedAt).toLocaleString()}`)
          : null,
        h("div", { className: "dmm-catalog-list", key: "list" }, rankList.map(rankCard)),
        rankings && !rankList.length ? h("div", { className: "dmm-empty", key: "nores" }, t("catalogNoResults")) : null,
      ] : null,

      tab === "qoder" ? [
        h("div", { className: "dmm-field-hint", key: "hint" }, t("catalogQoderHint")),
        qoder && !qoder.stale
          ? h("div", { className: "dmm-field-hint", key: "summary" },
              `${qoder.items.length} ${t("catalogConnectorsUnit")} · ${new Date(qoder.fetchedAt).toLocaleString()}`)
          : null,
        qoder?.stale
          ? h("div", { className: "dmm-warn", key: "stale" },
              `${t("catalogQoderStale")}${qoder.error ? `（${qoder.error}）` : ""} · ${new Date(qoder.fetchedAt).toLocaleString()}`)
          : null,
        h("div", { className: "dmm-catalog-search", key: "filter", style: { marginTop: 8 } },
          h("input", {
            className: "dmm-input", value: qQuery, placeholder: `${t("catalogFilter")}…`,
            onChange: (e: React.ChangeEvent<HTMLInputElement>) => setQQuery(e.target.value),
          })),
        qLoading && !qoder ? h("div", { key: "loading" }, skeletonList(t("catalogQoderLoading"))) : null,
        qError && !qoder
          ? h("div", { key: "error" },
              h("div", { className: "dmm-warn" }, qError),
              h("button", { className: "dmm-btn dmm-btn-secondary dmm-btn-sm", style: { marginTop: 6 }, onClick: () => void loadQoder() }, t("catalogRetry")))
          : null,
        h("div", { className: "dmm-catalog-list", key: "list" }, qList.map((entry) => card(entry, {
          busy: qDetailLoading === (entry.remoteId ?? entry.id),
          onDetail: () => void openQoderDetail(entry, "detail"),
          onInstall: () => void openQoderDetail(entry, "install"),
        }))),
        qoder && !qList.length ? h("div", { className: "dmm-empty", key: "nores" }, t("catalogNoResults")) : null,
      ] : null,

      tab === "trae" ? [
        h("div", { className: "dmm-field-hint", key: "hint" }, t("catalogTraeHint")),
        trae && !trae.stale
          ? h("div", { className: "dmm-field-hint", key: "summary" },
              `${trae.items.length} ${t("catalogConnectorsUnit")} · ${new Date(trae.fetchedAt).toLocaleString()}`)
          : null,
        trae?.stale
          ? h("div", { className: "dmm-warn", key: "stale" },
              `${t("catalogTraeStale")}${trae.error ? `（${trae.error}）` : ""} · ${new Date(trae.fetchedAt).toLocaleString()}`)
          : null,
        h("div", { className: "dmm-catalog-search", key: "filter", style: { marginTop: 8 } },
          h("input", {
            className: "dmm-input", value: trQuery, placeholder: `${t("catalogFilter")}…`,
            onChange: (e: React.ChangeEvent<HTMLInputElement>) => setTrQuery(e.target.value),
          })),
        trLoading && !trae ? h("div", { key: "loading" }, skeletonList(t("catalogTraeLoading"))) : null,
        trError && !trae
          ? h("div", { key: "error" },
              h("div", { className: "dmm-warn" }, trError),
              h("button", { className: "dmm-btn dmm-btn-secondary dmm-btn-sm", style: { marginTop: 6 }, onClick: () => void loadTrae() }, t("catalogRetry")))
          : null,
        h("div", { className: "dmm-catalog-list", key: "list" }, trList.map((entry) => card(entry))),
        trae && !trList.length ? h("div", { className: "dmm-empty", key: "nores" }, t("catalogNoResults")) : null,
      ] : null,

      tab === "workbuddy" ? [
        h("div", { className: "dmm-field-hint", key: "hint" }, t("catalogWorkbuddyHint")),
        workbuddy
          ? h("div", { className: "dmm-field-hint", key: "summary" },
              `${workbuddy.count} ${t("catalogConnectorsUnit")} · ${t("catalogInstallable")} ${workbuddy.installable} · ${new Date(workbuddy.fetchedAt).toLocaleString()}`)
          : null,
        h("div", { className: "dmm-catalog-search", key: "filter", style: { marginTop: 8 } },
          h("input", {
            className: "dmm-input", value: wbQuery, placeholder: `${t("catalogFilter")}…`,
            onChange: (e: React.ChangeEvent<HTMLInputElement>) => setWbQuery(e.target.value),
          })),
        wbLoading && !workbuddy ? h("div", { key: "loading" }, skeletonList(t("catalogWorkbuddyLoading"))) : null,
        wbError && !workbuddy
          ? h("div", { key: "error" },
              h("div", { className: "dmm-warn" }, wbError),
              h("button", { className: "dmm-btn dmm-btn-secondary dmm-btn-sm", style: { marginTop: 6 }, onClick: () => void loadWorkbuddy() }, t("catalogRetry")))
          : null,
        h("div", { className: "dmm-catalog-list", key: "list" }, wbList.map((entry) => card(entry))),
        workbuddy && !wbList.length ? h("div", { className: "dmm-empty", key: "nores" }, t("catalogNoResults")) : null,
        !wbStatus?.available ? h("div", { className: "dmm-empty", key: "noWB" }, t("catalogWbNotInstalled")) : null,
      ] : null,

      showOfflineFallback
        ? h("div", { className: "dmm-detail-section", key: "offline" },
            h("div", { className: "dmm-detail-section-title" }, t("catalogOfflineTitle")),
            h("div", { className: "dmm-field-hint", style: { marginBottom: 6 } }, t("catalogOfflineHint")),
            h("div", { className: "dmm-catalog-list" }, OFFICIAL_CATALOG.map((entry) => card(entry))))
        : null),
    h("div", { className: "dmm-modal-foot" },
      h("span", { className: "dmm-field-hint", style: { marginRight: "auto" } }, sourceLabel),
      h("button", { className: "dmm-btn dmm-btn-secondary", onClick: close }, t("cancel"))));
}

/** 极简 Markdown 渲染：标题 / 列表 / 代码块 / 行内代码 / 粗体 / 链接。不注入 HTML。 */
function renderInlineMarkdown(text: string, prefix: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /\[([^\]]+)\]\(([^)\s]+)\)|`([^`]+)`|\*\*([^*]+)\*\*/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let index = 0;
  while ((match = re.exec(text))) {
    if (match.index > last) out.push(text.slice(last, match.index));
    if (match[1] !== undefined && match[2] !== undefined) {
      const href = match[2];
      out.push(/^https?:\/\//i.test(href)
        ? h("a", { key: `${prefix}-a${index++}`, className: "dmm-link", href, target: "_blank", rel: "noreferrer noopener" }, match[1])
        : match[1]);
    } else if (match[3] !== undefined) {
      out.push(h("code", { key: `${prefix}-c${index++}`, className: "dmm-md-code" }, match[3]));
    } else if (match[4] !== undefined) {
      out.push(h("strong", { key: `${prefix}-b${index++}` }, match[4]));
    }
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function renderMarkdown(text: string): React.ReactNode {
  const all = text.replace(/\r\n/g, "\n").split("\n");
  const lines = all.slice(0, 600);
  const nodes: React.ReactNode[] = [];
  let code: string[] | null = null;
  let list: React.ReactNode[] = [];
  let key = 0;
  const flushList = () => {
    if (!list.length) return;
    nodes.push(h("ul", { className: "dmm-md-list", key: `ul${key++}` }, list));
    list = [];
  };
  for (const line of lines) {
    const fence = line.match(/^\s*```/);
    if (fence) {
      if (code) {
        nodes.push(h("pre", { className: "dmm-code-block", key: `code${key++}` }, code.join("\n")));
        code = null;
      } else {
        flushList();
        code = [];
      }
      continue;
    }
    if (code) {
      code.push(line);
      continue;
    }
    if (!line.trim()) {
      flushList();
      continue;
    }
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      flushList();
      const level = Math.min(heading[1].length, 3);
      nodes.push(h("div", { className: `dmm-md-h${level}`, key: `h${key++}` }, renderInlineMarkdown(heading[2], `h${key}`)));
      continue;
    }
    const item = line.match(/^\s*(?:[-*+]|\d+\.)\s+(.*)$/);
    if (item) {
      list.push(h("li", { key: `li${key++}` }, renderInlineMarkdown(item[1], `li${key}`)));
      continue;
    }
    flushList();
    nodes.push(h("div", { className: "dmm-md-p", key: `p${key++}` }, renderInlineMarkdown(line, `p${key}`)));
  }
  flushList();
  if (code) nodes.push(h("pre", { className: "dmm-code-block", key: `code${key++}` }, code.join("\n")));
  return h("div", { className: "dmm-readme" }, nodes);
}

function CatalogDetailView(props: {
  entry: CatalogEntry;
  t: (k: string) => string;
  isZh: boolean;
  installed: Array<{ source: SourceView; server: ServerView }>;
  onBack: () => void;
  onInstall: () => void;
  close: () => void;
}) {
  const { entry, t, isZh, installed, onBack, onInstall, close } = props;
  const readmeRequest = entry.source === "trae" && entry.remoteId
    ? `/catalog/trae/readme?id=${encodeURIComponent(entry.remoteId)}`
    : entry.repository
      ? `/catalog/readme?repo=${encodeURIComponent(entry.repository)}`
      : null;
  const [readme, setReadme] = useState<{ text: string; url: string; truncated: boolean } | null>(null);
  const [readmeError, setReadmeError] = useState<string | null>(null);
  const [readmeLoading, setReadmeLoading] = useState(Boolean(readmeRequest));
  const [readmeNonce, setReadmeNonce] = useState(0);

  useEffect(() => {
    let alive = true;
    if (!readmeRequest) {
      setReadmeLoading(false);
      return;
    }
    setReadmeLoading(true);
    callApi<{ text: string; url: string; truncated: boolean }>(readmeRequest)
      .then((data) => {
        if (!alive) return;
        setReadme(data);
        setReadmeError(null);
      })
      .catch((caught) => {
        if (alive) setReadmeError(caught instanceof Error ? caught.message : String(caught));
      })
      .finally(() => {
        if (alive) setReadmeLoading(false);
      });
    return () => { alive = false; };
  }, [readmeRequest, readmeNonce]);

  const fieldLabel = (field: CatalogField) => (isZh ? field.label : field.labelEn ?? field.label);
  const examples = (isZh ? entry.examples ?? entry.examplesEn : entry.examplesEn ?? entry.examples) ?? [];
  const labelFor = (key: string) => {
    const field = entry.fields.find((item) => item.key === key);
    return field ? fieldLabel(field) : key;
  };
  const displayTemplate = (text: string) => text.replace(/\{\{([\w-]+)\}\}/g, (_, key: string) => `<${labelFor(key)}>`);
  const command = [entry.command, ...(entry.args ?? []).map(displayTemplate)].filter(Boolean).join(" ");
  const infoRow = (label: string, value?: string) =>
    value
      ? h("div", { className: "dmm-detail-row", key: label },
          h("span", { className: "dmm-detail-label" }, label),
          h("span", { className: "dmm-detail-value" }, value))
      : null;
  const sectionTitle = (text: string) => h("div", { className: "dmm-detail-section-title" }, text);

  return h(ModalShell, { onClose: close, wide: true },
    h("div", { className: "dmm-modal-head" },
      h("button", { className: "dmm-btn dmm-btn-secondary dmm-btn-sm", onClick: onBack }, t("catalogBack")),
      h("div", { className: "dmm-modal-title" }, isZh ? entry.title : entry.titleEn ?? entry.title),
      h("button", { className: "dmm-close", onClick: close }, icon(ICONS.close))),
    h("div", { className: "dmm-modal-body" },
      h("div", { className: "dmm-catalog-title" },
        h("span", { className: "dmm-tag gray" }, entry.transport),
        entry.source === "official"
          ? h("span", { className: "dmm-tag blue" }, t("catalogOfficial"))
          : entry.source === "registry"
            ? h("span", { className: "dmm-tag cyan" }, t("catalogRegistry"))
            : entry.source === "mcpso"
              ? h("span", { className: "dmm-tag accent" }, t("catalogMcpso"))
              : entry.source === "qoder"
                ? h("span", { className: "dmm-tag purple" }, t("catalogQoder"))
                : entry.source === "trae"
                  ? h("span", { className: "dmm-tag cyan" }, t("catalogTrae"))
                  : h("span", { className: "dmm-tag purple" }, t("catalogWorkbuddy")),
        entry.installable === false
          ? h("span", { className: "dmm-tag yellow" }, entry.source === "workbuddy" ? t("catalogCliOnly") : t("catalogBrowseOnly"))
          : null,
        ...(entry.tags ?? []).map((tag) => h("span", { className: "dmm-tag gray", key: tag }, tag))),
      h("div", { className: "dmm-catalog-desc" }, isZh ? (entry.descriptionZh ?? entry.description) : entry.description),
      entry.warning ? h("div", { className: "dmm-catalog-warn" }, entry.warning) : null,
      examples.length
        ? h("div", { className: "dmm-detail-section" },
            sectionTitle(t("catalogExamples")),
            h("ul", { className: "dmm-md-list" },
              examples.map((example, index) => h("li", { key: index }, example))))
        : null,

      entry.source !== "workbuddy" && entry.source !== "qoder"
        ? h("div", { className: "dmm-detail-section" },
            sectionTitle(t("catalogReadme")),
            readmeLoading
              ? h("div", { className: "dmm-readme", role: "status", "aria-label": t("catalogReadmeLoading") },
                  h("div", { className: "dmm-readme-skel" },
                    h("div", { className: "dmm-skel", style: { width: "42%", height: 16 } }),
                    h("div", { className: "dmm-skel dmm-skel-line", style: { width: "96%" } }),
                    h("div", { className: "dmm-skel dmm-skel-line", style: { width: "88%" } }),
                    h("div", { className: "dmm-skel dmm-skel-line", style: { width: "93%" } }),
                    h("div", { className: "dmm-skel dmm-skel-line", style: { width: "61%" } }),
                    h("div", { className: "dmm-skel", style: { width: "34%", height: 16, marginTop: 6 } }),
                    h("div", { className: "dmm-skel dmm-skel-line", style: { width: "91%" } }),
                    h("div", { className: "dmm-skel dmm-skel-line", style: { width: "74%" } })))
              : readme
                ? renderMarkdown(readme.text)
                : h("div", { className: "dmm-readme" },
                    h("div", { className: "dmm-field-hint" },
                      readmeRequest ? `${t("catalogReadmeFailed")}: ${readmeError ?? ""}` : t("catalogNoRepo")),
                    readmeRequest && readmeError
                      ? h("button", {
                          className: "dmm-btn dmm-btn-secondary dmm-btn-sm",
                          style: { marginTop: 8 },
                          onClick: () => setReadmeNonce((value) => value + 1),
                        }, t("catalogRetry"))
                      : null),
            readme?.truncated ? h("div", { className: "dmm-field-hint" }, t("catalogReadmeTruncated")) : null,
            entry.repository
              ? h("a", { className: "dmm-link", href: entry.repository, target: "_blank", rel: "noreferrer noopener" }, t("catalogViewOnGitHub"))
              : null)
        : null,

      entry.source !== "workbuddy"
        ? h("div", { className: "dmm-detail-section" },
            sectionTitle(t("catalogRepository")),
            h("div", { className: "dmm-detail-list" },
              entry.repository
                ? h("div", { className: "dmm-detail-row" },
                    h("span", { className: "dmm-detail-label" }, "Git"),
                    h("a", { className: "dmm-detail-value dmm-link", href: entry.repository, target: "_blank", rel: "noreferrer noopener" }, entry.repository))
                : h("div", { className: "dmm-field-hint" }, t("catalogNoRepo")),
              entry.websiteUrl
                ? h("div", { className: "dmm-detail-row" },
                    h("span", { className: "dmm-detail-label" }, t("catalogWebsite")),
                    h("a", { className: "dmm-detail-value dmm-link", href: entry.websiteUrl, target: "_blank", rel: "noreferrer noopener" }, entry.websiteUrl))
                : null,
              entry.docUrl
                ? h("div", { className: "dmm-detail-row" },
                    h("span", { className: "dmm-detail-label" }, t("catalogGetCredential")),
                    h("a", { className: "dmm-detail-value dmm-link", href: entry.docUrl, target: "_blank", rel: "noreferrer noopener" },
                      isZh ? entry.docLabel ?? entry.docUrl : entry.docLabelEn ?? entry.docLabel ?? entry.docUrl))
                : null))
        : entry.docUrl
          ? h("div", { className: "dmm-detail-section" },
              sectionTitle(t("catalogGetCredential")),
              h("a", { className: "dmm-link", href: entry.docUrl, target: "_blank", rel: "noreferrer noopener" },
                isZh ? entry.docLabel ?? entry.docUrl : entry.docLabelEn ?? entry.docLabel ?? entry.docUrl))
          : null,

      h("div", { className: "dmm-detail-section" },
        sectionTitle(t("catalogBasicInfo")),
        h("div", { className: "dmm-detail-grid" },
          infoRow(t("catalogPackage"), entry.packageId),
          infoRow(t("catalogTransport"), entry.transport),
          infoRow(t("catalogRegistryName"), entry.registryName))),

      command
        ? h("div", { className: "dmm-detail-section" },
            sectionTitle(t("catalogCommand")),
            h("pre", { className: "dmm-code-block" }, command),
            h("div", { className: "dmm-field-hint" }, t("catalogDetailHint")))
        : null,

      entry.fields.length
        ? h("div", { className: "dmm-detail-section" },
            sectionTitle(t("catalogParams")),
            h("div", { className: "dmm-detail-list" }, entry.fields.map((field) => h("div", { className: "dmm-detail-row", key: field.key },
              h("span", { className: "dmm-detail-label" }, fieldLabel(field), field.required ? h("span", { className: "dmm-req" }, " *") : null),
              h("span", { className: "dmm-detail-value" }, field.description ?? (field.kind === "lines" ? "每行一个 / one per line" : ""))))))
        : null,

      entry.env && Object.keys(entry.env).length
        ? h("div", { className: "dmm-detail-section" },
            sectionTitle(t("catalogEnvVars")),
            h("div", { className: "dmm-detail-list" }, Object.keys(entry.env).map((key) => {
              const field = entry.fields.find((item) => item.key === key);
              return h("div", { className: "dmm-detail-row", key },
                h("span", { className: "dmm-detail-label" }, h("code", null, key)),
                h("span", { className: "dmm-detail-value" }, field?.description ?? (field?.required ? "required" : "")));
            })))
        : null,

      installed.length
        ? h("div", { className: "dmm-detail-section" },
            sectionTitle(t("catalogInstalledIn")),
            h("div", { className: "dmm-detail-list" }, installed.map(({ source, server }) => h("div", { className: "dmm-detail-row", key: `${source.key}/${server.name}` },
              h("span", { className: "dmm-detail-label" }, source.label),
              h("span", { className: "dmm-detail-value" }, `${server.name} · ${server.enabled ? t("enabledTag") : t("disabledTag")}`)))))
        : null),
    h("div", { className: "dmm-modal-foot" },
      h("button", { className: "dmm-btn dmm-btn-secondary", style: { marginRight: "auto" }, onClick: onBack }, t("cancel")),
      entry.installable === false
        ? null
        : h("button", { className: "dmm-btn dmm-btn-primary", onClick: onInstall }, icon(ICONS.plug, 13), t("catalogInstall"))));
}

function CatalogInstallView(props: {
  entry: CatalogEntry;
  t: (k: string) => string;
  sources: SourceView[];
  toast: (text: string, err?: boolean) => void;
  refresh: () => Promise<void>;
  isZh: boolean;
  onBack: () => void;
  close: () => void;
}) {
  const { entry, t, sources, toast, refresh, isZh, onBack, close } = props;
  const writable = sources.filter((source) => source.writable && !source.error);
  const fixedTarget = entry.installTarget;
  const fixedSource = fixedTarget ? sources.find((source) => source.key === fixedTarget) : null;
  const [targets, setTargets] = useState<string[]>(() =>
    fixedTarget ? [fixedTarget] : writable.slice(0, 1).map((source) => source.key));
  const [name, setName] = useState(entry.id);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(entry.fields.map((field) => [field.key, field.default ?? ""])));
  const [busy, setBusy] = useState(false);

  const missing = entry.fields.filter((field) => field.required && !(values[field.key] ?? "").trim());
  const canInstall = targets.length > 0 && name.trim().length > 0 && missing.length === 0 && !busy;

  const submit = async () => {
    if (!canInstall) return;
    setBusy(true);
    try {
      const spec = expandCatalogSpec(entry, values);
      const result = await callApi<{ results: Array<{ source: string; ok?: boolean; error?: string }> }>("/catalog/install", {
        method: "POST", headers: MUTATION_HEADERS,
        body: JSON.stringify({ name: name.trim(), targets, spec }),
      });
      const failed = (result.results ?? []).filter((item) => item.ok === false);
      if (failed.length) {
        toast(`${t("catalogPartial")}: ${failed.map((item) => `${item.source}: ${item.error ?? ""}`).join("; ")}`, true);
      } else {
        toast(t("catalogInstallDone"));
        onBack();
      }
      await refresh();
    } catch (caught) {
      toast(`${t("toastFailed")}: ${caught instanceof Error ? caught.message : String(caught)}`, true);
    } finally {
      setBusy(false);
    }
  };

  const fieldLabel = (field: CatalogField) => (isZh ? field.label : field.labelEn ?? field.label);

  return h(ModalShell, { onClose: close, wide: true },
    h("div", { className: "dmm-modal-head" },
      h("button", { className: "dmm-btn dmm-btn-secondary dmm-btn-sm", onClick: onBack }, t("catalogBack")),
      h("div", { className: "dmm-modal-title" }, `${t("catalogInstall")} · ${isZh ? entry.title : entry.titleEn ?? entry.title}`),
      h("button", { className: "dmm-close", onClick: close }, icon(ICONS.close))),
    h("div", { className: "dmm-modal-body" },
      h("div", { className: "dmm-catalog-desc" }, isZh ? (entry.descriptionZh ?? entry.description) : entry.description),
      entry.warning ? h("div", { className: "dmm-catalog-warn" }, entry.warning) : null,
      h("div", { className: "dmm-field" },
        h("label", { className: "dmm-field-label" }, t("catalogTargets")),
        fixedTarget
          ? h("div", { className: "dmm-field-hint" }, `${t("catalogFixedTarget")} · ${fixedSource?.label ?? fixedTarget}`)
          : writable.length
            ? h("div", { className: "dmm-check-list" }, writable.map((source) => {
              const checked = targets.includes(source.key);
              return h("label", { className: "dmm-check", key: source.key },
                h("input", {
                  type: "checkbox", checked,
                  onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                    setTargets((current) => e.target.checked ? [...current, source.key] : current.filter((key) => key !== source.key)),
                }),
                h("span", null, source.label));
            }))
            : h("div", { className: "dmm-field-hint" }, t("catalogNoTargets"))),
      h("div", { className: "dmm-field" },
        h("label", { className: "dmm-field-label" }, t("catalogName")),
        h("input", { className: "dmm-input", value: name, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setName(e.target.value) })),
      entry.fields.map((field) => h("div", { className: "dmm-field", key: field.key },
        h("label", { className: "dmm-field-label" }, fieldLabel(field), field.required ? h("span", { className: "dmm-req" }, " *") : null),
        field.kind === "lines"
          ? h("textarea", {
              className: "dmm-textarea", style: { minHeight: 64 }, value: values[field.key] ?? "",
              placeholder: field.placeholder ?? "",
              onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) =>
                setValues((current) => ({ ...current, [field.key]: e.target.value })),
            })
          : h("input", {
              className: "dmm-input", type: field.secret ? "password" : "text", value: values[field.key] ?? "",
              placeholder: field.placeholder ?? "",
              onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                setValues((current) => ({ ...current, [field.key]: e.target.value })),
            }),
        field.description ? h("div", { className: "dmm-field-hint" }, field.description) : null)),
      entry.docUrl
        ? h("div", { className: "dmm-field" },
            h("a", { className: "dmm-link", href: entry.docUrl, target: "_blank", rel: "noreferrer noopener" },
              isZh ? entry.docLabel ?? entry.docUrl : entry.docLabelEn ?? entry.docLabel ?? entry.docUrl))
        : null),
    h("div", { className: "dmm-modal-foot" },
      h("button", { className: "dmm-btn dmm-btn-secondary", onClick: onBack }, t("cancel")),
      entry.installable === false
        ? null
        : h("button", { className: "dmm-btn dmm-btn-primary", disabled: !canInstall, onClick: () => void submit() }, t("catalogInstall"))));
}

// ---------- 会话输入区连接器快捷选择（conversation.input.left） ----------
// ➕ 所在的 composer 左排：插头按钮 + 已启用连接器的首字母 chip。
// 悬停/点击弹出自绘浮层（portal 到 document.body，composer 容器会裁剪 fixed 元素），
// 浮层里直接开关 DSH 自己的 MCP 服务器；chip = 当前启用中的连接器，点 chip 打开浮层。
interface PickerRow { sourceKey: string; writable: boolean; active?: boolean; server: ServerView; }

// 宿主没有直给的「打开某节设置」服务；设置壳挂在 sidebar.settings 槽位上并公开 store seat
//（actions.openSection 一次设好 activeId + open）。老壳没有 openSection 时退回
//「settings.open 命令 + 点同名导航行」，逐字匹配避免子串误点。参照 dsh-codearts 的实现。
interface SettingsShellHandle {
  create?: () => { actions?: { openSection?: (id: string) => void; open?: () => void } } | undefined;
}
function openPluginSettings(ctx: ClientContext, sectionId: string, label: () => string): boolean {
  try {
    const entries = ctx.slots?.entries?.("sidebar.settings") as readonly { store?: SettingsShellHandle }[] | undefined;
    const openSection = entries?.[0]?.store?.create?.()?.actions?.openSection;
    if (typeof openSection === "function") {
      openSection(sectionId);
      return true;
    }
  } catch { /* 换下一条路 */ }
  let invoke: ((id: string, context?: unknown) => void) | undefined;
  try {
    invoke = (ctx.get?.("shortcuts") as { invoke?: (id: string, context?: unknown) => void } | undefined)?.invoke;
  } catch { /* 软取失效 */ }
  if (typeof invoke !== "function") return false;
  try {
    invoke("settings.open", { modal: null });
  } catch {
    return false;
  }
  const want = label().trim();
  if (!want) return true;
  let clicked = false;
  for (const delay of [0, 60, 70, 80, 90]) {
    setTimeout(() => {
      if (clicked) return;
      try {
        const scope = document.querySelector('[data-shortcut-modal="settings"]') ?? document;
        const row = Array.from(scope.querySelectorAll<HTMLElement>("button"))
          .find((button) => (button.textContent ?? "").trim() === want);
        if (row) {
          clicked = true;
          row.click();
        }
      } catch { /* 再等一轮 */ }
    }, delay);
  }
  return true;
}

function ComposerConnectorPicker(props: { t: (k: string) => string; ctx?: ClientContext; onOpenSettings?: () => void }) {
  const { t, ctx, onOpenSettings } = props;
  const theme = useHostTheme();
  const { servers: managedServers } = useManagedStatus(ctx);
  const unhealthyCount = managedServers.filter((view) => {
    const state = view.status?.state;
    return state === "failed" || state === "reconnecting" || state === "waiting-authorization" || state === "waiting-credentials";
  }).length;
  const [rows, setRows] = useState<PickerRow[] | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mode, setMode] = useState<"closed" | "hover" | "pinned">("closed");
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pos, setPos] = useState<{ left: number; bottom: number } | null>(null);
  const [search, setSearch] = useState("");
  const [active, setActive] = useState(0);
  const [showCatalog, setShowCatalog] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const toastSeq = useRef(0);
  const openTimer = useRef(0);
  const closeTimer = useRef(0);
  const open = mode !== "closed";

  const pushToast = useCallback((text: string, err?: boolean) => {
    const id = ++toastSeq.current;
    setToasts((list) => [...list, { id, text, err }]);
    setTimeout(() => setToasts((list) => list.filter((item) => item.id !== id)), 2600);
  }, []);

  const load = useCallback(async () => {
    try {
      const data = await callApi<Snapshot>("/state");
      const allowed = Array.isArray(data.profileFilter) && data.profileFilter.length
        ? new Set(data.profileFilter)
        : null;
      const list: PickerRow[] = [];
      for (const source of data.sources ?? []) {
        if ((source.group ?? source.key) !== "dsh" || source.error) continue;
        // 面板里按 Profile 筛选后，快捷列表也只显示所选 profile，避免同名条目重复
        if (allowed && source.key.startsWith("dsh-profile-") && !allowed.has(source.key.slice("dsh-profile-".length))) continue;
        for (const server of source.servers) list.push({ sourceKey: source.key, writable: source.writable, active: source.active, server });
      }
      setRows(list);
      setSnapshot(data);
      setLoadError(null);
    } catch (err) {
      setLoadError(String(err instanceof Error ? err.message : err));
    }
  }, []);

  const managedByName = useMemo(() => {
    const map = new Map<string, ManagedServerView>();
    for (const view of managedServers) map.set(view.name, view);
    return map;
  }, [managedServers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows ?? [];
    return (rows ?? []).filter((row) => `${row.server.name} ${row.server.summary}`.toLowerCase().includes(q));
  }, [rows, search]);
  const activeIndex = Math.min(active, Math.max(0, filtered.length - 1));

  useEffect(() => { setActive(0); }, [search, open]);
  useEffect(() => {
    if (!open) return;
    try {
      listRef.current?.querySelector(".dmm-cp-row.active")?.scrollIntoView({ block: "nearest" });
    } catch { /* 滚动失败不影响操作 */ }
  }, [activeIndex, open]);
  useEffect(() => {
    if (open && mode === "pinned") searchRef.current?.focus();
  }, [open, mode]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => () => {
    window.clearTimeout(openTimer.current);
    window.clearTimeout(closeTimer.current);
  }, []);

  const clearTimers = () => {
    window.clearTimeout(openTimer.current);
    window.clearTimeout(closeTimer.current);
  };

  const show = (target: "hover" | "pinned") => {
    clearTimers();
    const rect = btnRef.current?.getBoundingClientRect();
    if (rect) {
      const width = 304;
      setPos({
        left: Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - width - 8)),
        bottom: window.innerHeight - rect.top + 8,
      });
    }
    setMode(target);
    setSearch("");
    void load();
  };

  const scheduleOpen = () => {
    window.clearTimeout(closeTimer.current);
    openTimer.current = window.setTimeout(() => show("hover"), 120);
  };
  const scheduleClose = () => {
    window.clearTimeout(openTimer.current);
    closeTimer.current = window.setTimeout(() => setMode((cur) => (cur === "hover" ? "closed" : cur)), 250);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setMode("closed");
    };
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popRef.current?.contains(target) || btnRef.current?.contains(target)) return;
      setMode("closed");
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousedown", onDown, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", onDown, true);
    };
  }, [open]);

  const toggle = async (row: PickerRow) => {
    const key = `${row.sourceKey}/${row.server.name}`;
    setBusy(key);
    setActionError(null);
    try {
      await callApi(row.server.enabled ? "/disable" : "/enable", {
        method: "POST", headers: MUTATION_HEADERS,
        body: JSON.stringify({ source: row.sourceKey, name: row.server.name }),
      });
      await load();
    } catch (err) {
      setActionError(`${t("toastFailed")}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(null);
    }
  };

  const enabled = (rows ?? []).filter((row) => row.server.enabled);

  const popup = h("div", {
    ref: popRef, className: "dmm dmm-cp-pop", "data-theme": theme, role: "menu",
    style: pos ? { left: pos.left, bottom: pos.bottom } : undefined,
    onMouseEnter: clearTimers,
    onMouseLeave: scheduleClose,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActive((value) => Math.min(value + 1, Math.max(0, filtered.length - 1)));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActive((value) => Math.max(value - 1, 0));
      } else if (e.key === "Enter") {
        e.preventDefault();
        const row = filtered[activeIndex];
        if (row && row.writable && busy !== `${row.sourceKey}/${row.server.name}`) void toggle(row);
      }
    },
  },
    h("div", { className: "dmm-cp-pop-head" },
      icon(ICONS.plug, 13), t("pickerTitle"),
      h("span", { className: "grow" }),
      rows ? h("span", { className: "dmm-field-hint" }, `${enabled.length}/${rows.length}`) : null),
    actionError ? h("div", { className: "dmm-cp-err", style: { padding: "8px 12px", textAlign: "left" } }, actionError) : null,
    rows && rows.length
      ? h("div", { className: "dmm-cp-search" },
          h("input", {
            ref: searchRef, value: search, placeholder: t("pickerSearch"),
            onChange: (e: React.ChangeEvent<HTMLInputElement>) => setSearch(e.target.value),
          }))
      : null,
    h("div", { className: "dmm-cp-list", ref: listRef },
      loadError && rows === null
        ? [
            h("div", { className: "dmm-cp-err", key: "e" }, `${t("pickerFailed")}: ${loadError}`),
            h("div", { style: { textAlign: "center", paddingBottom: 10 }, key: "r" },
              h("button", {
                className: "dmm-btn dmm-btn-secondary dmm-btn-sm",
                onClick: () => { setRows(null); setLoadError(null); void load(); },
              }, t("catalogRetry"))),
          ]
        : rows === null
          ? [0, 1, 2].map((i) => h("div", { className: "dmm-cp-skel-row", key: i, "aria-hidden": true },
              h("span", { className: "dmm-skel dmm-skel-icon" }),
              h("div", { style: { flex: 1 } },
                h("div", { className: "dmm-skel dmm-skel-line", style: { width: "42%" } }),
                h("div", { className: "dmm-skel dmm-skel-line", style: { width: "72%", marginTop: 6 } }))))
          : rows.length === 0
            ? h("div", { className: "dmm-cp-empty" }, t("pickerEmpty"))
            : filtered.length === 0
              ? h("div", { className: "dmm-cp-empty" }, t("pickerNoMatch"))
              : filtered.map((row, index) => {
                const rowKey = `${row.sourceKey}/${row.server.name}`;
                const meta = row.active === false ? null : statusMeta(managedByName.get(row.server.name));
                return h("div", {
                  className: `dmm-cp-row${row.server.enabled ? "" : " off"}${index === activeIndex ? " active" : ""}`,
                  key: rowKey,
                  onMouseEnter: () => setActive(index),
                },
                  h("div", { className: "dmm-cp-row-main" },
                    h("div", { className: "dmm-cp-row-name" }, row.server.name, h("span", { className: "dmm-tag gray" }, row.server.transport),
                      meta ? h("span", { className: `dmm-tag ${meta.tone}` }, h("span", { className: "dots" }), t(meta.key)) : null),
                    h("div", { className: "dmm-cp-row-sub", title: row.server.summary }, row.server.summary)),
                  h("button", {
                    className: "dmm-switch", role: "switch", "aria-checked": row.server.enabled,
                    disabled: !row.writable || busy === rowKey,
                    title: row.server.enabled ? t("switchDisable") : t("switchEnable"),
                    onClick: () => void toggle(row),
                  }));
              })),
    rows && rows.length ? h("div", { className: "dmm-cp-hint" }, t("pickerHint")) : null,
    h("div", { className: "dmm-cp-foot" },
      h("button", {
        className: "dmm-cp-act",
        onClick: () => { setMode("closed"); setShowCatalog(true); },
      }, icon(ICONS.plus, 12), t("pickerDiscover")),
      onOpenSettings
        ? h("button", {
            className: "dmm-cp-act",
            onClick: () => { setMode("closed"); onOpenSettings(); },
          },
            t("pickerOpenSettings"),
            h("span", { style: { display: "inline-flex", transform: "rotate(-90deg)" } }, icon(ICONS.chevron, 12)))
        : null));

  const catalogLayer = showCatalog ? createPortal(
    h("div", { className: "dmm", "data-theme": theme },
      h("style", null, BOARD_CSS + PICKER_CSS),
      h(CatalogModal, {
        t, sources: snapshot?.sources ?? [], refresh: load, toast: pushToast,
        close: () => setShowCatalog(false),
      }),
      toasts.length
        ? h("div", { className: "dmm-toast-wrap" }, toasts.map((item) => h("div", { key: item.id, className: `dmm-toast${item.err ? " err" : ""}` }, item.text)))
        : null),
    document.body) : null;

  return h("span", { className: "dmm dmm-cp", "data-theme": theme },
    h("style", null, BOARD_CSS + PICKER_CSS),
    h("button", {
      ref: btnRef, type: "button",
      className: `dmm-cp-btn${open ? " on" : ""}`,
      title: `${t("pickerTitle")}${enabled.length ? ` · ${enabled.length}` : ""}${unhealthyCount ? ` · ${unhealthyCount} ${t("healthTitle")}` : ""}`,
      onMouseEnter: scheduleOpen,
      onMouseLeave: scheduleClose,
      onClick: () => { clearTimers(); if (mode === "pinned") setMode("closed"); else show("pinned"); },
    },
      icon(ICONS.plug, 15),
      enabled.length
        ? h("span", { className: "dmm-cp-badge", "aria-hidden": true }, enabled.length > 99 ? "99+" : String(enabled.length))
        : null,
      unhealthyCount ? h("span", { className: "dmm-cp-alert", "aria-hidden": true }) : null),
    open && pos ? createPortal(popup, document.body) : null,
    catalogLayer);
}

// ---------- 会话面板：连接器异常 ----------
export function ConnectorHealthSection(props: { t: (k: string) => string; ctx: ClientContext; onOpen: () => void }) {
  const { t, ctx, onOpen } = props;
  const theme = useHostTheme();
  const { servers } = useManagedStatus(ctx);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const bad = servers.filter((view) => {
    const state = view.status?.state;
    return state === "failed" || state === "reconnecting" || state === "waiting-authorization" || state === "waiting-credentials";
  });
  if (!bad.length) return null;
  const restart = async (name: string) => {
    const manager = managerOf(ctx);
    if (!manager?.restart) return;
    setBusy(name);
    setError(null);
    try {
      await manager.restart(name);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };
  return h("div", { className: "dmm dmm-health", "data-theme": theme },
    h("style", null, BOARD_CSS),
    h("div", { className: "dmm-health-head" },
      h("span", { className: "dmm-health-title" }, t("healthTitle")),
      h("span", { className: "dmm-tag red" }, h("span", { className: "dots" }), String(bad.length)),
      h("span", { style: { flex: 1 } }),
      h("button", { className: "dmm-btn dmm-btn-secondary dmm-btn-sm", onClick: onOpen }, t("healthOpen"))),
    error ? h("div", { className: "dmm-health-error" }, error) : null,
    h("div", { className: "dmm-health-list" }, bad.map((view) => {
      const meta = statusMeta(view);
      const detail = meta?.key === "statusConnected" ? `${meta.detail ?? "0"} ${t("toolsUnit")}` : meta?.detail;
      const retryable = meta?.key === "statusFailed" || meta?.key === "statusReconnecting" || meta?.key === "statusCredentials";
      return h("div", { className: "dmm-health-row", key: view.name },
        h("span", { className: "dmm-health-name" }, view.name),
        meta ? h("span", { className: `dmm-tag ${meta.tone}`, title: detail }, h("span", { className: "dots" }), t(meta.key)) : null,
        h("span", { className: "dmm-health-detail", title: detail }, detail ?? ""),
        retryable ? h("button", {
          className: "dmm-btn dmm-btn-secondary dmm-btn-sm", disabled: busy === view.name,
          onClick: () => void restart(view.name),
        }, t("healthRestart")) : null);
    })));
}

/** 不依赖宿主 toast 服务的轻量提示（命令面板等无面板上下文的场景）。 */
function floatingToast(text: string, err?: boolean) {
  try {
    const el = document.createElement("div");
    el.textContent = text;
    el.style.cssText = [
      "position:fixed", "left:50%", "bottom:28px", "transform:translateX(-50%)",
      "z-index:2147483000", "max-width:min(520px,80vw)", "padding:8px 14px",
      "border-radius:10px", "font-size:13px", "line-height:18px",
      "color:#fff", `background:${err ? "rgba(190,45,45,.94)" : "rgba(32,36,44,.94)"}`,
      "box-shadow:0 8px 28px rgba(0,0,0,.28)", "pointer-events:none",
    ].join(";");
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  } catch { /* 无 DOM 时忽略 */ }
}

// ---------- 斜杠命令 /mcp ----------
function registerMcpCommand(ctx: ClientContext, t: (k: string) => string) {
  const register = (scope: ClientContext) => {
    const commandUi = scope.commandUi ?? (scope.get?.("commandUi") as ClientContext["commandUi"] | undefined);
    if (!commandUi?.register) return;
    try {
      commandUi.register({
        name: "mcp",
        label: () => t("commandLabel"),
        description: () => t("commandDesc"),
        available: () => true,
        ui: {
          kind: "popupSelect",
          searchLabels: () => ({
            placeholder: t("commandSearchPlaceholder"),
            empty: t("commandSearchEmpty"),
            noResults: t("commandSearchNoResults"),
          }),
          options: async (_session: unknown, signal: AbortSignal) => {
            const data = await callApi<Snapshot>("/state");
            if (signal.aborted) return [];
            const out: Array<Record<string, unknown>> = [];
            for (const source of data.sources ?? []) {
              if ((source.group ?? source.key) !== "dsh" || source.error) continue;
              for (const server of source.servers) {
                out.push({
                  id: JSON.stringify([source.key, server.name]),
                  label: server.name,
                  detail: server.summary,
                  badge: server.enabled ? t("enabledTag") : t("disabledTag"),
                  group: { name: source.key, label: source.label },
                });
              }
            }
            return out;
          },
          onSelect: async (option: { id?: string }) => {
            let sourceKey = "";
            let name = "";
            try {
              const parsed = JSON.parse(String(option.id ?? "")) as [string, string];
              sourceKey = String(parsed[0] ?? "");
              name = String(parsed[1] ?? "");
            } catch { return; }
            if (!sourceKey || !name) return;
            try {
              const data = await callApi<Snapshot>("/state");
              const source = (data.sources ?? []).find((item) => item.key === sourceKey);
              const server = source?.servers.find((item) => item.name === name);
              if (!server) throw new Error(t("pickerFailed"));
              await callApi(server.enabled ? "/disable" : "/enable", {
                method: "POST", headers: MUTATION_HEADERS,
                body: JSON.stringify({ source: sourceKey, name }),
              });
              floatingToast(`${name} · ${server.enabled ? t("toastDisabled") : t("toastEnabled")}`);
            } catch (err) {
              floatingToast(`${t("toastCommandFailed")}: ${err instanceof Error ? err.message : String(err)}`, true);
            }
          },
        },
      });
    } catch (reason) {
      console.warn("mcp-manager: register /mcp command failed:", reason);
    }
  };
  try {
    if (typeof ctx.inject === "function") ctx.inject(["commandUi"], register);
    else register(ctx);
  } catch (reason) {
    console.warn("mcp-manager: inject commandUi failed:", reason);
  }
}

// ---------- 入口 ----------
const NS = "mcp-manager";

// ---------- 设置侧栏导航图标（用户提供的双 C 环线稿，用 currentColor 适配明暗主题） ----------
function McpNavIcon(props?: { size?: number }) {
  const size = props?.size ?? 16;
  // viewBox 收紧到图形实际边界（含描边），否则在 16px 图标里图形只占一半、显得偏小偏左
  return h("svg", {
    xmlns: "http://www.w3.org/2000/svg", viewBox: "8 14 72 72", width: size, height: size, "aria-hidden": true,
  },
    h("path", { d: "M50 22 A 24 24 0 1 0 50 78", stroke: "currentColor", strokeWidth: 8, fill: "none", strokeLinecap: "round" }),
    h("path", { d: "M50 34 A 16 16 0 1 1 50 66", stroke: "currentColor", strokeWidth: 8, fill: "none", strokeLinecap: "round" }),
  );
}

export function apply(ctx: ClientContext) {
  const t = makeT(ctx);

  const renderPanel = () => h(McpManagerApp, { t, ctx });
  const openSettings = () => { openPluginSettings(ctx, "mcp-manager", () => t("title")); };

  // 设置页入口
  if (ctx.slots && typeof ctx.slots.inject === "function") {
    try {
      ctx.slots.inject("settings.section", () => {
        try {
          return ctx.slots!.register(
            { name: "settings.section", id: "mcp-manager", order: 26, label: () => t("title"), locale: NS },
            () => h("div", { style: { minHeight: "70vh" } }, renderPanel()),
          );
        } catch (reason) {
          console.warn("mcp-manager: register settings.section failed:", reason);
          return () => {};
        }
      });
    } catch (reason) {
      console.warn("mcp-manager: inject settings.section failed:", reason);
    }

    // 设置侧栏的专属图标：宿主声明该槽位时才注册，老宿主不声明则自动跳过
    try {
      ctx.slots.inject("settings.section.icon", () => {
        try {
          return ctx.slots!.register(
            { name: "settings.section.icon", id: "mcp-manager", locale: NS },
            McpNavIcon as React.ComponentType<{ size?: number }>,
          );
        } catch (reason) {
          console.warn("mcp-manager: register settings.section.icon failed:", reason);
          return () => {};
        }
      });
    } catch (reason) {
      console.warn("mcp-manager: inject settings.section.icon failed:", reason);
    }

    // 会话输入区左排（➕ 旁边）：连接器快捷选择；老宿主没声明该槽位时自动跳过
    try {
      ctx.slots.inject("conversation.input.left", () => {
        try {
          return ctx.slots!.register(
            { name: "conversation.input.left", id: "mcp-manager-connectors", order: 90, label: () => t("pickerTitle"), locale: NS },
            () => h(ComposerConnectorPicker, {
              t,
              ctx,
              onOpenSettings: openSettings,
            }),
          );
        } catch (reason) {
          console.warn("mcp-manager: register conversation.input.left failed:", reason);
          return () => {};
        }
      });
    } catch (reason) {
      console.warn("mcp-manager: inject conversation.input.left failed:", reason);
    }

    // 插件页一级 Tab：连接器中心（DSH 0.3 的 plugins.tab）
    try {
      ctx.slots.inject("plugins.tab", () => {
        try {
          return ctx.slots!.register(
            { name: "plugins.tab", id: "mcp-connectors", order: 20, label: () => t("pluginTabLabel"), locale: NS },
            () => h(McpManagerApp, { t, ctx }),
          );
        } catch (reason) {
          console.warn("mcp-manager: register plugins.tab failed:", reason);
          return () => {};
        }
      });
    } catch (reason) {
      console.warn("mcp-manager: inject plugins.tab failed:", reason);
    }

    // 原生「连接器」页的按钮：跳到我们的跨 Agent 管理页（实验性标签启用时才出现）
    try {
      ctx.slots.inject("connectors.actions", () => {
        try {
          return ctx.slots!.register(
            { name: "connectors.actions", id: "mcp-connectors", order: 50, label: () => t("nativeAction"), locale: NS },
            () => h("button", {
              type: "button",
              onClick: openSettings,
              style: {
                padding: "4px 10px", border: "1px solid var(--border-button-default)",
                borderRadius: "999px", background: "var(--bg-primary-default)",
                color: "var(--text-primary)", fontSize: "12px", lineHeight: "18px", cursor: "pointer",
              },
            }, t("nativeAction")),
          );
        } catch (reason) {
          console.warn("mcp-manager: register connectors.actions failed:", reason);
          return () => {};
        }
      });
    } catch (reason) {
      console.warn("mcp-manager: inject connectors.actions failed:", reason);
    }

    // 会话面板：只显示异常连接器（失败 / 重连 / 待授权）
    try {
      ctx.slots.inject("conversation.session.panel.section", () => {
        try {
          return ctx.slots!.register(
            { name: "conversation.session.panel.section", id: "mcp-connectors", order: 90, label: () => t("healthTitle"), locale: NS },
            () => h(ConnectorHealthSection, { t, ctx, onOpen: openSettings }),
          );
        } catch (reason) {
          console.warn("mcp-manager: register session panel failed:", reason);
          return () => {};
        }
      });
    } catch (reason) {
      console.warn("mcp-manager: inject session panel failed:", reason);
    }
  }

  registerMcpCommand(ctx, t);
}

export const inject = ["slots", "locale"];
export const name = "mcp-manager";
