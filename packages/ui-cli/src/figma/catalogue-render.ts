import { declaredDevices, deviceAxes, type DeviceStats } from "./devices.ts"
import {
  implementationOrder,
  type DeltaNode,
  type PageRename,
  type SnapshotDelta,
} from "./snapshot.ts"
import { deltaWorkSet } from "./work-set.ts"
import type { Workspace } from "../adapters/workspace.ts"
import type { DevicePolicy } from "../schemas/devices.ts"
import type { InventoryNode, Registry } from "../schemas/catalogue.ts"
import type { TokenDrift } from "./tokens.ts"

export interface CatalogueRenderContext {
  workspace: Workspace
  inventory: { fileKey: string }
  registry: Registry
  delta: SnapshotDelta
  live: InventoryNode[] | null
  committed: InventoryNode[]
  liveVersion?: string
  devicePolicy: DevicePolicy | null
  deviceStats: DeviceStats | null
  bulkByNode: Map<string, { status?: string }>
  bulkByPage: Map<string, { status?: string }>
  entries: Registry["entries"]
  /** The variables the same run read, when the run asked for them. */
  tokenDrift?: TokenDrift | null
  /** The `.Regole` ledger compared with its snapshot, as `figma rules plan` reads it. */
  rulesDrift?: RulesDrift | null
  /** The comment threads the same run read, when it read them. */
  commentDrift?: CommentDrift | null
}

export type RulesDrift = {
  new: readonly string[]
  stale: readonly string[]
  removed: readonly string[]
  consolidated: number
}

export type CommentDrift = { threads: number; open: number }

type DeltaKey = "added" | "changed" | "renamed" | "moved" | "removed" | "affected" | "baseline"

const classes: Array<[DeltaKey, string]> = [
  ["added", "New nodes"],
  ["changed", "Changed nodes"],
  ["renamed", "Renamed identities"],
  ["moved", "Moved identities"],
  ["removed", "Removed nodes"],
  ["affected", "Affected implementations"],
  ["baseline", "Missing design baseline"],
]

const deviceInstruction =
  "A `Device` axis is part of the contract: inspect and render **every** declared " +
  "device (`.agents/skills/figma-to-code/references/devices/scope.md`); save one case per device."

function nodeLink(fileKey: string, nodeId: string): string {
  return `https://www.figma.com/design/${fileKey}?node-id=${nodeId.replace(":", "-")}`
}

function boxText(box: { width: number; height: number } | undefined): string {
  return box ? `${box.width}×${box.height}` : "box unknown"
}

function renderDevices(
  fileKey: string,
  policy: DevicePolicy | null,
  node: InventoryNode,
  changed: Map<string, string>,
): string[] {
  if (!policy) return []
  const variants = node.variants ?? []
  const devices = declaredDevices(policy, node)
  if (!variants.length) {
    if (!devices.length) return []
    const axes = deviceAxes(policy, node)
      .map((axis) => `\`${axis.token}\``)
      .join(", ")
    return [
      `- devices (${devices.length} declared by ${axes}): ` +
        `${devices.map((device) => `\`${device}\``).join(" · ")} · no per-variant box in this export`,
      `  - ${deviceInstruction}`,
    ]
  }
  const lines = [`- devices (${devices.length} declared):`]
  for (const variant of variants) {
    const change = changed.get(variant.nodeId)
    lines.push(
      `  - \`${variant.device ?? "any"}\` · \`${variant.nodeId}\` · ${boxText(variant.box)} · ` +
        `[${variant.name}](${nodeLink(fileKey, variant.nodeId)}) · ${change ? `changed (${change})` : "unchanged"}`,
    )
  }
  lines.push(
    devices.length
      ? `  - ${deviceInstruction}`
      : "  - no device declared: one composition at every width",
  )
  return lines
}

function reviewInstructions(delta: SnapshotDelta): string[] {
  return [
    "",
    "## Instructions — review",
    "",
    ...(delta.pageRenames.length
      ? [
          "A renamed page asks for no node decision: the marker in its name is the design owner's, not a change to the drawing. Read the page card, then carry on with the nodes below.",
          "",
        ]
      : []),
    "For every node below, record one decision in `src/catalog/figma/registry.json`:",
    "",
    '1. still matches the source → set `status: "implemented"`;',
    "2. must change → update the component and its story in this PR, then set `implemented`;",
    "3. out of scope → set `excluded` with a reason.",
    "",
    "## Instructions — agent handoff",
    "",
    "This pull request is the handoff: a coding agent completes the alignment on this branch.",
    "",
    "- Procedure: follow `AGENTS.md`: the `figma-to-code` skill (Figma delta use case) for the alignment and the `pagopa-ui-standards` skill for every component it touches; Figma stays read-only.",
    "- Inspect each node below in Figma with the Figma MCP (`get_design_context`, `get_screenshot`) or `pnpm nx run pagopa-ui-cli:figma:export` when `FIGMA_TOKEN` is in the environment.",
    "- Record every decision in `src/catalog/figma/registry.json`; an `implemented` entry needs `target.module`, `target.export` and `target.story`, and a story that renders the export.",
    "- The public API is frozen (`src/pagopa-ui.ts`); historical `pending` nodes are reviewed per node on demand, never in bulk.",
    "- Run the verify chain below and report the results. Commit the alignment on this branch; the merge is the review record.",
    "",
    "## Instructions — verify",
    "",
    "Run and report the green chain documented in `CONTRIBUTING.md`:",
    "`pnpm nx run workspace:verify`",
    "",
  ]
}

const valueOf = (value: unknown): string =>
  typeof value === "string" ? value : JSON.stringify(value ?? null)

/** The token half of the summary: named only when the run read the variables. */
function tokenSummary(drift: TokenDrift | null | undefined): string[] {
  if (!drift) return []
  const total =
    drift.added.length +
    drift.changed.length +
    drift.renamed.length +
    drift.removed.length +
    drift.unmapped.length +
    drift.unreadable.length
  return [`- Tokens: ${total}`]
}

/**
 * The variables the same run compared with `packages/tokens/src/manifest.json`.
 * A variable nobody curated is `unmapped` rather than silence: it is drift the
 * review has to see, and the run never fails the scheduled job over it.
 */
// The boxes and the comments sit outside the design fingerprint, so the delta
// above cannot see them: a session reads this section to know whether the review
// record it is merging is the whole of what moved.
function renderRulesAndComments(
  rules: RulesDrift | null | undefined,
  comments: CommentDrift | null | undefined,
): string[] {
  if (!rules && !comments) return []
  const lines: string[] = ["## Rules and comments", ""]
  if (rules) {
    const behind = rules.new.length + rules.stale.length + rules.removed.length
    lines.push(
      `- \`.Regole\` cards: ${rules.new.length} new · ${rules.stale.length} stale · ${rules.removed.length} removed · ${rules.consolidated} consolidated in the ledger`,
    )
    if (behind)
      lines.push(
        "",
        "A new or stale card needs `pnpm ui-cli figma rules mark <cardId> --disposition <disposition>` in the session that read it, a removed one needs `pnpm ui-cli figma rules sync`. The ledger stays a reviewed change, so this run only reports it.",
      )
  }
  if (comments) lines.push(`- comments: ${comments.threads} threads, ${comments.open} open`)
  return [...lines, ""]
}

const tokenDriftIntro =
  "Compared with `packages/tokens/src/manifest.json`; `update tokens` pins the values once the review accepts them."

/** One line per variable that moved; a rename-heavy run produces thousands. */
function tokenDriftEntries(drift: TokenDrift): string[] {
  return [
    ...drift.added.map(
      (entry) => `- added: \`${entry.name}\` (\`${entry.id}\`) = ${valueOf(entry.value)}`,
    ),
    ...drift.changed.map(
      (change) => `- changed: \`${change.name}\` ${valueOf(change.from)} → ${valueOf(change.to)}`,
    ),
    ...drift.renamed.map(
      (rename) => `- renamed: \`${rename.from}\` → \`${rename.to}\` (id \`${rename.id}\`)`,
    ),
    ...drift.removed.map((entry) => `- removed: \`${entry.name}\` (id \`${entry.id}\`)`),
    ...drift.unmapped.map((name) => `- unmapped: \`${name}\` — outside every curated namespace`),
    ...drift.unreadable.map((line) => `- unreadable: ${line}`),
  ]
}

/** The record the review branch carries: what moved, one vector at a time. */
export function renderTokenDriftRecord(drift: TokenDrift, fileKey: string) {
  return {
    generatedAt: new Date().toISOString(),
    fileKey,
    counts: {
      added: drift.added.length,
      changed: drift.changed.length,
      renamed: drift.renamed.length,
      removed: drift.removed.length,
      unmapped: drift.unmapped.length,
      unreadable: drift.unreadable.length,
    },
    added: drift.added,
    changed: drift.changed,
    renamed: drift.renamed,
    removed: drift.removed,
    unmapped: drift.unmapped,
    unreadable: drift.unreadable,
  }
}

function renderDriftNode(
  context: CatalogueRenderContext,
  node: DeltaNode,
  key: DeltaKey,
  changedVariants: Map<string, string>,
): string[] {
  const { registry, inventory } = context
  const lines: string[] = []
  const entry = registry.entries[node.nodeId]
  const target = entry?.target
    ? ` · target \`${entry.target.module}#${entry.target.export}\`` +
      (entry.target.story ? ` · story \`${entry.target.story}\`` : "")
    : ""
  lines.push(
    `### ${node.name}`,
    "",
    `- node: \`${node.nodeId}\` · [open in Figma](${nodeLink(inventory.fileKey, node.nodeId)})`,
    `- class: ${key}${node.change ? ` · change: ${node.change}` : ""}`,
    `- page: ${node.pageName}`,
    `- registry status: \`${entry?.status ?? "unaccounted"}\`${target}`,
  )
  if (key !== "removed")
    lines.push(...renderDevices(inventory.fileKey, context.devicePolicy, node, changedVariants))
  return [...lines, ""]
}

const pageMarkerLegend =
  "A page name ends with the design owner's marker: 🟢 ready for implementation, " +
  "🟠 in progress, 🚧 design work running, ❓ an open question. A marker change draws " +
  "nothing new, so the page itself owes no decision; a node card still appears below " +
  "whenever a node on that page changed."

/** One card per page: the name moved, and the node cards report the drawing. */
function renderPageRename(context: CatalogueRenderContext, page: PageRename): string[] {
  return [
    `### ${page.to}`,
    "",
    `- page: \`${page.pageId}\` · [open in Figma](${nodeLink(context.inventory.fileKey, page.pageId)})`,
    `- name: \`${page.from}\` → \`${page.to}\``,
    `- nodes on the page: ${page.nodesOnPage}`,
  ]
}

/**
 * GitHub refuses a pull request body over 65,536 characters, and the drift run
 * must not fail on the size of its own handoff: a first census of a large library
 * carries hundreds of cards, and that is a run the review needs. The body is
 * capped below the limit and the cards the cap drops are named by class;
 * `delta.json`, uploaded with the run, carries all of them, so the review keeps
 * its record and the pull request opens.
 */
const PR_BODY_LIMIT = 60_000

/**
 * The page summary names at most this many pages: it is the one line of the
 * head that grows with the library, and every line outside the budgeted
 * sections needs a bounded self for the cap to hold.
 */
const PAGE_SUMMARY_LIMIT = 40

interface CardSection {
  label: string
  /** Lines between the heading and the first card, each with its blank line. */
  intro?: string[]
  /** One rendered card per item of the class, its heading already inside it. */
  cards: string[]
  /** What closes a section the budget cut, with the count of what it left out. */
  notice?: (omitted: number) => string
}

/**
 * One card's text, closing with the blank line that separates it from the next.
 * The lines may already end on an empty one (`renderDriftNode` closes with it),
 * and a second blank line would only be paid for, never rendered.
 */
const cardText = (lines: string[]): string => `${lines.join("\n").replace(/\n+$/, "")}\n`

const omissionNotice = (omitted: number): string =>
  `- ${omitted} more card(s) not shown — \`delta.json\` in the run artifacts carries them.`

const tokenOmissionNotice = (omitted: number): string =>
  `- ${omitted} more token drift entries not shown — \`docs/figma-drift/token-drift.json\` carries the whole record.`

/**
 * A class rendering at most `shown` cards. Reading it at zero is the section's
 * longest possible self — its heading and its notice with the whole count
 * omitted — so the budget can reserve it before a single card is chosen.
 */
function sectionText(section: CardSection, shown: number): string {
  const text = [
    `## ${section.label}`,
    "",
    ...(section.intro ?? []),
    ...section.cards.slice(0, shown),
    ...(section.cards.length > shown
      ? [(section.notice ?? omissionNotice)(section.cards.length - shown), ""]
      : []),
  ].join("\n")
  return text.endsWith("\n") ? text : `${text}\n`
}

/**
 * How many of a class's cards fit in `allowance`, counting each as its own text
 * plus the newline that separates it from the one before. `sectionText` joins
 * the cards with a newline and the budget was reserved against the section's
 * zero-card self, so charging that separator keeps the sum of the cards under
 * the reservation and the body under `PR_BODY_LIMIT`.
 */
function fitCards(
  section: CardSection,
  from: number,
  allowance: number,
): { shown: number; spent: number } {
  let shown = from
  let spent = 0
  while (shown < section.cards.length) {
    const cost = section.cards[shown].length + 1
    if (spent + cost > allowance) break
    spent += cost
    shown += 1
  }
  return { shown, spent }
}

/**
 * Water-filling: each class takes a fair share of what the classes before it
 * left, so a wide class cannot crowd out a narrow one, and a class whose cards
 * all fit gives its remainder to the next. A card never overflows the pool, so
 * the sum of what the cards cost stays inside the budget even when a single
 * card is taller than a share.
 */
function cardsUnderBudget(sections: readonly CardSection[], budget: number): number[] {
  const shown = sections.map(() => 0)
  let pool = budget
  sections.forEach((section, index) => {
    const fitted = fitCards(section, 0, Math.floor(pool / (sections.length - index)))
    shown[index] = fitted.shown
    pool -= fitted.spent
  })
  // A narrow class returns most of its share, so the pool can still hold cards a
  // wide class was cut for. Spend it on their omitted prefixes, in body order.
  sections.forEach((section, index) => {
    const fitted = fitCards(section, shown[index], pool)
    shown[index] = fitted.shown
    pool -= fitted.spent
  })
  return shown
}

export function renderCataloguePrBody(context: CatalogueRenderContext): string {
  const { inventory, delta } = context
  const date = new Date().toISOString().slice(0, 10)
  const changedVariants = new Map(
    delta.changedVariants.map((change) => [change.nodeId, change.class]),
  )
  const pages = new Map<string, number>()
  for (const [key] of classes) {
    for (const node of delta[key]) pages.set(node.pageName, (pages.get(node.pageName) ?? 0) + 1)
  }
  const head = [
    `# Figma drift — ${date}`,
    "",
    `Live snapshot compared with \`src/catalog/figma/inventory.json\` (file \`${inventory.fileKey}\`).`,
    "The inventory is refreshed and every production node below is queued as `pending`; merging this PR is the review record.",
    "",
    "## Summary",
    "",
    ...classes.map(([key, label]) => `- ${label}: ${delta[key].length}`),
    `- Renamed pages: ${delta.pageRenames.length}`,
    ...tokenSummary(context.tokenDrift),
  ]
  if (pages.size) {
    const listed = [...pages].slice(0, PAGE_SUMMARY_LIMIT)
    const more = pages.size - listed.length
    head.push(
      "",
      `By page: ${listed.map(([page, count]) => `${page} (${count})`).join(" · ")}` +
        (more ? ` · + ${more} more pages` : ""),
    )
  }
  head.push(...reviewInstructions(delta))
  const tokenEntries = context.tokenDrift ? tokenDriftEntries(context.tokenDrift) : []
  const tail = [
    ...(context.tokenDrift && !tokenEntries.length
      ? ["## Token drift", "", "None: the variables match the committed manifest.", ""]
      : []),
    ...renderRulesAndComments(context.rulesDrift, context.commentDrift),
    "## Artifacts",
    "",
    "- `delta.json`: the machine-readable delta of this run, with every node card the body cap leaves out.",
    "- `run.json`: the run metrics (`figmaChangeAt`, `handoffPrAt`, the counts).",
    "- `rules-plan.txt`: the rules ledger compared with the snapshot, as the job log prints it.",
    "- `comments.txt`: the comment threads the same run read.",
    "- `pr-body.md`: this generated body.",
    "",
    "## Handoff and metrics",
    "",
    "- Local procedure: `docs/figma-drift-handoff.md`.",
    "- `handoffPrAt − figmaChangeAt`: recorded in `run.json`.",
    "- `mergedAt − handoffPrAt`: read after the merge with `gh pr view <number> --json mergedAt`.",
    "",
  ]
  const pageSections: CardSection[] = delta.pageRenames.length
    ? [
        {
          label: "Renamed pages",
          intro: [pageMarkerLegend, ""],
          cards: delta.pageRenames.map((page) => cardText(renderPageRename(context, page))),
        },
      ]
    : []
  const sections: CardSection[] = [
    ...pageSections,
    ...classes
      .filter(([key]) => delta[key].length > 0)
      .map(([key, label]) => ({
        label,
        cards: delta[key].map((node) =>
          cardText(renderDriftNode(context, node, key, changedVariants)),
        ),
      })),
    ...(tokenEntries.length
      ? [
          {
            label: "Token drift",
            intro: [tokenDriftIntro, ""],
            // Entries stay adjacent lines, so they carry no closing blank line.
            cards: tokenEntries,
            notice: tokenOmissionNotice,
          },
        ]
      : []),
  ]
  const headText = head.join("\n")
  const tailText = tail.join("\n")
  const fixed =
    headText.length +
    tailText.length +
    sections.reduce((total, section) => total + sectionText(section, 0).length, 0) +
    sections.length +
    1
  const shown = cardsUnderBudget(sections, PR_BODY_LIMIT - fixed)
  return [
    headText,
    ...sections.map((section, index) => sectionText(section, shown[index])),
    tailText,
  ].join("\n")
}

export function renderCatalogueDelta(context: CatalogueRenderContext) {
  const { inventory, delta, live, committed, entries, bulkByNode, bulkByPage } = context
  const statusOf = (node: InventoryNode): string =>
    entries[node.nodeId]?.status ??
    bulkByNode.get(node.nodeId)?.status ??
    bulkByPage.get(node.pageId)?.status ??
    "unaccounted"
  const selected = new Set(deltaWorkSet(delta, entries))
  return {
    generatedAt: new Date().toISOString(),
    fileKey: inventory.fileKey,
    liveVersion: context.liveVersion ?? null,
    counts: Object.fromEntries(classes.map(([key]) => [key, delta[key].length])),
    pageRenames: delta.pageRenames,
    nodes: Object.fromEntries(
      classes.map(([key]) => [
        key,
        delta[key].map((node) => ({
          nodeId: node.nodeId,
          name: node.name,
          pageName: node.pageName,
          change: node.change ?? null,
          status: statusOf(node),
          target: entries[node.nodeId]?.target ?? null,
        })),
      ]),
    ),
    changedVariants: delta.changedVariants.map((change) => ({
      nodeId: change.nodeId,
      device: change.device ?? null,
      class: change.class,
    })),
    implementationOrder: implementationOrder(live ?? committed, selected),
    devices: context.deviceStats,
  }
}
