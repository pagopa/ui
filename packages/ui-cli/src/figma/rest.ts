import fs from "node:fs"
import { randomUUID } from "node:crypto"
import path from "node:path"
import { z } from "zod"
import { readField } from "../lib/object.ts"
import { round2 } from "../lib/round.ts"

const DocumentSchema = z.looseObject({
  id: z.string(),
  type: z.string(),
  name: z.string(),
  children: z
    .array(z.looseObject({ id: z.string(), type: z.string(), name: z.string().optional() }))
    .optional(),
})

const NodeRecordSchema = z.looseObject({
  document: DocumentSchema.optional(),
  components: z.record(z.string(), z.unknown()).optional(),
  componentSets: z.record(z.string(), z.unknown()).optional(),
})

const ImagesResponseSchema = z.looseObject({
  images: z.record(z.string(), z.string().nullable()).optional(),
})

const NodeDocumentsResponseSchema = z.looseObject({
  fileKey: z.string().optional(),
  version: z.union([z.string(), z.number()]).optional(),
  nodes: z.record(z.string(), NodeRecordSchema).optional(),
})

const PublishedNodeSchema = z.looseObject({
  node_id: z.string(),
  key: z.string().optional(),
  name: z.string().optional(),
  type: z.string().optional(),
  containing_frame: z
    .looseObject({
      pageId: z.string().optional(),
      page_id: z.string().optional(),
      pageName: z.string().optional(),
    })
    .optional(),
})

const ComponentInventorySchema = z.looseObject({
  meta: z.looseObject({ components: z.array(PublishedNodeSchema) }),
})

const ComponentSetInventorySchema = z.looseObject({
  meta: z.looseObject({ component_sets: z.array(PublishedNodeSchema) }),
})

const FileHeaderSchema = z.looseObject({
  version: z.string(),
  lastModified: z.string().optional(),
})

const FileResponseSchema = z.looseObject({
  version: z.string(),
  lastModified: z.string().optional(),
  document: z.looseObject({
    children: z.array(z.looseObject({ id: z.string(), name: z.string() })),
  }),
})

const ApiResponseSchema = z.looseObject({
  error: z.unknown().optional(),
  err: z.unknown().optional(),
})

const LocalVariableSchema = z.looseObject({
  id: z.string(),
  name: z.string(),
  key: z.string().optional(),
  variableCollectionId: z.string(),
  resolvedType: z.string(),
  valuesByMode: z.record(z.string(), z.unknown()),
  hiddenFromPublishing: z.boolean().optional(),
})

const LocalVariablesResponseSchema = z.looseObject({
  meta: z.looseObject({
    variableCollections: z
      .record(
        z.string(),
        z.looseObject({
          name: z.string().optional(),
          defaultModeId: z.string().optional(),
        }),
      )
      .optional(),
    variables: z.record(z.string(), LocalVariableSchema).optional(),
  }),
})

// A style is published by key and carries its value on the node it names, so a
// style read is the list plus one batched document read per fifty styles.
const FileStylesResponseSchema = z.looseObject({
  meta: z.looseObject({
    styles: z
      .array(
        z.looseObject({
          key: z.string(),
          name: z.string(),
          style_type: z.string(),
          node_id: z.string().optional(),
        }),
      )
      .optional(),
  }),
})

const StyleNodeSchema = z.looseObject({
  style: z
    .looseObject({
      fontFamily: z.string().optional(),
      fontStyle: z.string().optional(),
      fontWeight: z.number().optional(),
      fontSize: z.number().optional(),
      lineHeightPx: z.number().optional(),
      lineHeightUnit: z.string().optional(),
      letterSpacing: z.number().optional(),
    })
    .optional(),
  effects: z
    .array(
      z.looseObject({
        type: z.string(),
        visible: z.boolean().optional(),
        color: z.record(z.string(), z.unknown()).optional(),
        offset: z.looseObject({ x: z.number(), y: z.number() }).optional(),
        radius: z.number().optional(),
        spread: z.number().optional(),
      }),
    )
    .optional(),
})

const StyleNodesResponseSchema = z.looseObject({
  nodes: z.record(z.string(), z.looseObject({ document: StyleNodeSchema.optional() })).optional(),
})

export type FigmaDocument = z.infer<typeof DocumentSchema>
export type PublishedNode = z.infer<typeof PublishedNodeSchema>
export type FigmaFileHeader = { version: string; lastModified?: string }

// The file header alone: the version pins a reading and `lastModified` says
// when the file last changed. One small call answers "is there anything to
// align?" without reading any node document.
export async function fetchFileHeader(fileKey: string, token: string): Promise<FigmaFileHeader> {
  const file = await get(`files/${fileKey}?depth=1`, FileHeaderSchema, token)
  if (typeof file.version !== "string" || !file.version) {
    throw new Error("Figma returned no file version")
  }
  return { version: file.version, lastModified: file.lastModified }
}

// The reader gives a slow answer another chance instead of failing the command
// that wanted it: Figma holds the connection while it renders a large file, so
// a single abort is a transient read, not a verdict. The 90 s cap stays; each
// retryable answer gets its own budget, because a stalled connection deserves
// fewer attempts than a rate-limit answer that recovers in seconds.
const REQUEST_TIMEOUT_MS = 90_000
const MAX_HTTP_ATTEMPTS = 6
const MAX_TRANSPORT_ATTEMPTS = 3

// undici reports a dropped socket as `TypeError("fetch failed")` with the
// system error in `cause`; these are the transport failures a fresh attempt can
// fix. A bad token or a response the schema no longer matches fails the first
// time, because asking again would answer the same.
const TRANSIENT_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "EPIPE",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
  "UND_ERR_SOCKET",
])

function transportFailure(error: unknown): boolean {
  const name = readField(error, "name")
  if (name === "TimeoutError" || name === "AbortError") return true
  const code = readField(readField(error, "cause"), "code")
  return typeof code === "string" && TRANSIENT_CODES.has(code)
}

function describeFailure(error: unknown): string {
  if (readField(error, "name") === "TimeoutError") {
    return `timed out after ${REQUEST_TIMEOUT_MS / 1000} s`
  }
  const code = readField(readField(error, "cause"), "code")
  const message = error instanceof Error ? error.message : String(error)
  return typeof code === "string" && code ? `${message} (${code})` : message
}

// `Retry-After` is in seconds or an HTTP-date (RFC 9110) when Figma sends it;
// an unparsable value falls back to the exponential wait, capped so one answer
// cannot park a job for long.
function waitSeconds(attempt: number, retryAfter: string | null, now = Date.now()): number {
  let declared = Number.NaN
  if (retryAfter !== null) {
    const numeric = Number(retryAfter)
    if (Number.isFinite(numeric)) {
      declared = numeric
    } else {
      const parsed = Date.parse(retryAfter)
      if (Number.isFinite(parsed)) declared = Math.ceil((parsed - now) / 1000)
    }
  }
  const seconds = Number.isFinite(declared) && declared > 0 ? declared : 2 ** attempt
  return Math.min(seconds, 30)
}

function wait(seconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, seconds * 1000))
}

type Reply<T> = { ok: true; data: T } | { ok: false; status: number; retryAfter: string | null }

async function retryFetch<T>(
  label: string,
  request: () => Promise<Reply<T>>,
  formatHttpError: (status: number, retryAfter: string | null) => string,
): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    let reply: Reply<T>
    try {
      reply = await request()
    } catch (error) {
      const last = attempt >= MAX_TRANSPORT_ATTEMPTS - 1
      if (!transportFailure(error) || last) {
        throw new Error(`${label}: ${describeFailure(error)}`, { cause: error })
      }
      await wait(waitSeconds(attempt, null))
      continue
    }
    if (reply.ok) return reply.data
    const retryable = reply.status === 429 || reply.status >= 500
    if (!retryable || attempt >= MAX_HTTP_ATTEMPTS - 1) {
      throw new Error(formatHttpError(reply.status, reply.retryAfter))
    }
    await wait(waitSeconds(attempt, reply.retryAfter))
  }
}

async function read<T>(
  url: string,
  headers: Record<string, string> | undefined,
  readBody: (response: Response) => Promise<T>,
): Promise<Reply<T>> {
  const response = await fetch(url, {
    method: "GET",
    ...(headers ? { headers } : {}),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      retryAfter: response.headers?.get?.("retry-after") ?? null,
    }
  }
  // The abort covers the body too: a response that stalls mid-stream rejects
  // here, so the caller retries it like any other transport failure.
  return { ok: true, data: await readBody(response) }
}

async function get<T>(endpoint: string, schema: z.ZodType<T>, token: string): Promise<T> {
  if (!token.trim()) throw new Error("Figma REST requests require a resolved token")
  // A large read is a burst of requests; Figma answers 429 with a Retry-After
  // and occasionally lets one request stall. Waiting and asking again is part
  // of the reader, not of every caller.
  const url = `https://api.figma.com/v1/${endpoint}`
  const data = await retryFetch(
    `Figma GET ${endpoint}`,
    () => read(url, { "X-Figma-Token": token }, (response) => response.json()),
    (status, retryAfter) =>
      `Figma GET ${endpoint}: HTTP ${status}${retryAfter ? `; retry after ${retryAfter} seconds` : ""}`,
  )
  const api = ApiResponseSchema.parse(data)
  if (api.error || api.err) throw new Error(`Figma GET ${endpoint}: API error`)
  return schema.parse(data)
}

// CDN asset downloads (rendered SVGs and PNGs) never carry credentials, and
// they share the same retry discipline as the API reader so a single dropped
// socket or 5xx on one of fifty images does not fail the whole export.
async function fetchAsset<T>(
  id: string,
  url: string,
  readBody: (response: Response) => Promise<T>,
): Promise<T> {
  return retryFetch(
    `Figma asset ${id}`,
    () => read(url, undefined, readBody),
    (status) => `Figma asset ${id}: HTTP ${status}`,
  )
}

export async function fetchFigmaImages(
  fileKey: string,
  version: string,
  ids: string[],
  token: string,
): Promise<Map<string, string>> {
  const assets = new Map<string, string>()
  for (let start = 0; start < ids.length; start += 50) {
    const batch = ids.slice(start, start + 50)
    const query = new URLSearchParams({
      ids: batch.join(","),
      version,
      format: "svg",
      contents_only: "true",
      use_absolute_bounds: "true",
      svg_include_node_id: "true",
    })
    const data = await get(`images/${fileKey}?${query}`, ImagesResponseSchema, token)
    await Promise.all(
      batch.map(async (id) => {
        const url = data.images?.[id]
        if (typeof url !== "string" || new URL(url).protocol !== "https:") {
          throw new Error(`Figma could not render variant ${id}`)
        }
        assets.set(id, await fetchAsset(id, url, (response) => response.text()))
      }),
    )
  }
  return assets
}

// The pinned PNG of each node, at scale 1: the review image of a diagnostic
// run. The version is explicit, so the picture belongs to the same source pin as
// the numbers the run compares.
export async function fetchFigmaImagesPng(
  fileKey: string,
  version: string,
  ids: string[],
  token: string,
): Promise<Map<string, Buffer>> {
  const assets = new Map<string, Buffer>()
  for (let start = 0; start < ids.length; start += 50) {
    const batch = ids.slice(start, start + 50)
    const query = new URLSearchParams({
      ids: batch.join(","),
      version,
      format: "png",
      scale: "1",
    })
    const data = await get(`images/${fileKey}?${query}`, ImagesResponseSchema, token)
    await Promise.all(
      batch.map(async (id) => {
        const url = data.images?.[id]
        if (typeof url !== "string" || new URL(url).protocol !== "https:") {
          throw new Error(`Figma could not render node ${id} as PNG`)
        }
        assets.set(
          id,
          await fetchAsset(id, url, async (response) => Buffer.from(await response.arrayBuffer())),
        )
      }),
    )
  }
  return assets
}

export async function fetchFigmaNodeDocuments(
  fileKey: string,
  version: string,
  ids: string[],
  token: string,
): Promise<Map<string, FigmaDocument>> {
  if (typeof fileKey !== "string" || !fileKey.trim()) {
    throw new Error("Pinned Figma node reads require a file key")
  }
  if (typeof version !== "string" || !version.trim()) {
    throw new Error("Pinned Figma node reads require an explicit snapshot version")
  }
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string" || !/^\d+:\d+$/.test(id))) {
    throw new Error("Pinned Figma node reads require valid node IDs")
  }

  const documents = new Map<string, FigmaDocument>()
  const selected = [...new Set(ids)]
  for (let start = 0; start < selected.length; start += 50) {
    const batch = selected.slice(start, start + 50)
    const query = new URLSearchParams({
      ids: batch.join(","),
      version,
      geometry: "paths",
    })
    const data = await get(
      `files/${encodeURIComponent(fileKey)}/nodes?${query}`,
      NodeDocumentsResponseSchema,
      token,
    )
    if (data.fileKey !== undefined && data.fileKey !== fileKey) {
      throw new Error(`Figma returned node documents for the wrong file`)
    }
    if (data.version !== undefined && String(data.version) !== version) {
      throw new Error(`Figma returned node documents for the wrong version`)
    }
    for (const id of batch) {
      const document = data.nodes?.[id]?.document
      if (!document) {
        throw new Error(`Figma node ${id} is missing at pinned version ${version}`)
      }
      if (document.id !== id) {
        throw new Error(
          `Figma returned node ${document.id ?? "(missing)"} for requested node ${id}`,
        )
      }
      if (typeof document.type !== "string" || typeof document.name !== "string") {
        throw new Error(`Figma node ${id} has an incomplete document at pinned version ${version}`)
      }
      documents.set(id, document)
    }
  }
  return documents
}

type McpNode = {
  nodeId: string
  name: string
  type: string
  assetKey?: string
  pageId: string
  pageName: string
}

async function fetchSnapshotNodes(
  fileKey: string,
  version: string,
  ids: string[],
  token: string,
  nodes: Record<string, z.infer<typeof NodeRecordSchema>>,
): Promise<void> {
  for (let start = 0; start < ids.length; start += 50) {
    const batch = ids.slice(start, start + 50)
    const query = new URLSearchParams({ ids: batch.join(","), version, geometry: "paths" })
    const data = await get(`files/${fileKey}/nodes?${query}`, NodeDocumentsResponseSchema, token)
    for (const id of batch) {
      const record = data.nodes?.[id]
      if (!record?.document || record.document.id !== id) {
        throw new Error(
          `Figma node ${id} is missing at version ${version}; no snapshot was written`,
        )
      }
      nodes[id] = record
    }
  }
}

function publishedRecord(
  node: PublishedNode,
  pages: Map<string, string>,
  nodes: Record<string, z.infer<typeof NodeRecordSchema>>,
  mcpIds: Set<string>,
  restIds: Set<string>,
) {
  const pageId = node.containing_frame?.pageId ?? node.containing_frame?.page_id
  if (!pageId || !pages.has(pageId)) {
    throw new Error(`Figma node ${node.node_id} has no valid containing page`)
  }
  return {
    node_id: node.node_id,
    key: node.key,
    name: nodes[node.node_id]?.document?.name,
    containing_frame: { pageId, pageName: pages.get(pageId) },
    sources: [
      ...(mcpIds.has(node.node_id) ? ["mcp"] : []),
      ...(restIds.has(node.node_id) ? ["rest"] : []),
    ],
  }
}

export async function fetchFigmaSnapshot(fileKey: string, mcpNodes: McpNode[], token: string) {
  const [componentData, setData, file] = await Promise.all([
    get(`files/${fileKey}/components`, ComponentInventorySchema, token),
    get(`files/${fileKey}/component_sets`, ComponentSetInventorySchema, token),
    get(`files/${fileKey}?depth=1`, FileResponseSchema, token),
  ])
  if (
    !Array.isArray(componentData.meta?.components) ||
    !Array.isArray(setData.meta?.component_sets) ||
    typeof file.version !== "string" ||
    !Array.isArray(file.document?.children)
  ) {
    throw new Error("Figma returned an incomplete published inventory or file version")
  }
  const pages = new Map(file.document.children.map((page) => [page.id, page.name]))
  const restIds = new Set(
    [...componentData.meta.components, ...setData.meta.component_sets].map((node) => node.node_id),
  )
  const mcpIds = new Set(mcpNodes.map((node) => node.nodeId))
  const mcpOnly = mcpNodes
    .filter((node) => !restIds.has(node.nodeId))
    .map((node) => ({
      node_id: node.nodeId,
      name: node.name,
      type: node.type,
      key: node.assetKey,
      containing_frame: { pageId: node.pageId, pageName: node.pageName },
    }))
  const sets = [
    ...setData.meta.component_sets,
    ...mcpOnly.filter((node) => node.type === "COMPONENT_SET"),
  ]
  const nodes: Record<string, z.infer<typeof NodeRecordSchema>> = {}
  await fetchSnapshotNodes(
    fileKey,
    file.version,
    sets.map((node) => node.node_id),
    token,
    nodes,
  )
  const variants = new Set(
    Object.values(nodes).flatMap((record) =>
      (record.document?.children ?? [])
        .filter((child) => child.type === "COMPONENT")
        .map((child) => child.id),
    ),
  )
  const components = [
    ...componentData.meta.components,
    ...mcpOnly.filter((node) => node.type === "COMPONENT"),
  ].filter((node) => !variants.has(node.node_id))
  await fetchSnapshotNodes(
    fileKey,
    file.version,
    components.map((node) => node.node_id),
    token,
    nodes,
  )
  return {
    fileKey,
    version: file.version,
    lastModified: file.lastModified,
    meta: {
      components: components.map((node) => publishedRecord(node, pages, nodes, mcpIds, restIds)),
      component_sets: sets.map((node) => publishedRecord(node, pages, nodes, mcpIds, restIds)),
    },
    nodes,
  }
}

export type FigmaSnapshot = Awaited<ReturnType<typeof fetchFigmaSnapshot>>

// The pinned snapshot is a large document: the compact form of the live file is
// already around 160 MB, and its pretty form is past V8's string cap, so
// `JSON.stringify(snapshot, null, 2)` dies with "Invalid string length" and no
// file is written at all. This writer emits the compact JSON `figma export`
// always produced — the file is local and gitignored, so it is read, never
// diffed — one member and one node record at a time: the largest string it
// builds is a single record, never the whole document.
export function writeFigmaSnapshot(file: string, snapshot: FigmaSnapshot): void {
  const { nodes, ...head } = snapshot
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temporary = `${file}.${randomUUID()}.tmp`
  try {
    const descriptor = fs.openSync(temporary, "wx")
    try {
      fs.writeSync(descriptor, `${JSON.stringify(head).slice(0, -1)},"nodes":{`)
      let separator = ""
      for (const [id, record] of Object.entries(nodes)) {
        fs.writeSync(descriptor, `${separator}${JSON.stringify(id)}:${JSON.stringify(record)}`)
        separator = ","
      }
      fs.writeSync(descriptor, "}}\n")
    } finally {
      fs.closeSync(descriptor)
    }
    fs.renameSync(temporary, file)
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary)
  }
}

// ------------------------------------------------------- pages, rules, comments

const FilePagesSchema = z.looseObject({
  version: z.string(),
  document: z.looseObject({
    id: z.string(),
    name: z.string(),
    children: z.array(z.looseObject({ id: z.string(), name: z.string(), type: z.string() })),
  }),
})

const NodeTreesSchema = z.looseObject({
  nodes: z.record(z.string(), z.looseObject({ document: z.unknown().optional() })),
})

const CommentsResponseSchema = z.looseObject({
  comments: z.array(
    z.looseObject({
      id: z.string(),
      parent_id: z.string().optional(),
      user: z.looseObject({ handle: z.string().optional() }).optional(),
      created_at: z.string(),
      resolved_at: z.string().nullable().optional(),
      message: z.string(),
      order_id: z.string().nullish(),
      client_meta: z.looseObject({ node_id: z.string().optional() }).nullish(),
    }),
  ),
})

export type FigmaPage = { id: string; name: string }
export type FigmaComment = {
  id: string
  parentId: string | null
  nodeId: string | null
  author: string
  createdAt: string
  resolvedAt: string | null
  message: string
  order: string
}

export type FigmaFilePages = { version: string; pages: FigmaPage[] }

// The page list and the version come from the same read: the page trees are
// then read at that version, so a file that changes between two calls cannot
// pair one version's page list with another version's documents.
export async function fetchFilePages(fileKey: string, token: string): Promise<FigmaFilePages> {
  const file = await get(`files/${fileKey}?depth=1`, FilePagesSchema, token)
  return {
    version: file.version,
    pages: file.document.children
      .filter((child) => child.type === "CANVAS")
      .map((child) => ({ id: child.id, name: child.name })),
  }
}

async function forEachBatch<T>(
  items: T[],
  size: number,
  visit: (batch: T[]) => Promise<void>,
): Promise<void> {
  const selected = [...new Set(items)]
  for (let start = 0; start < selected.length; start += size) {
    await visit(selected.slice(start, start + size))
    if (start + size < selected.length) await new Promise((resolve) => setTimeout(resolve, 120))
  }
}

// The raw document of each node, children included. The published-node reader
// above stops at the direct children; the rules boxes need the whole card
// subtree, so they get their own reader instead of a widened shared schema.
export async function fetchNodeTrees(
  fileKey: string,
  version: string,
  ids: string[],
  token: string,
  depth = 10,
): Promise<Map<string, unknown>> {
  const documents = new Map<string, unknown>()
  // A page read is a shallow list of children: many ids per request keep the
  // burst small. A card subtree is deep and heavy: a few ids at a time.
  const size = depth <= 2 ? 20 : 4
  await forEachBatch(ids, size, async (batch) => {
    const query = new URLSearchParams({ ids: batch.join(","), version, depth: String(depth) })
    const data = await get(
      `files/${encodeURIComponent(fileKey)}/nodes?${query}`,
      NodeTreesSchema,
      token,
    )
    for (const id of batch) {
      const record = data.nodes[id]
      if (!record?.document) throw new Error(`Figma REST returned no document for ${id}`)
      documents.set(id, record.document)
    }
  })
  return documents
}

const ExistingNodesSchema = z.looseObject({
  nodes: z.record(z.string(), z.looseObject({ document: z.unknown() }).nullish()).optional(),
})

export type NodeExistence = "exists" | "deleted" | "unknown"

// A pinned existence probe: a node that still exists answers with its
// document, a node explicitly nulled by Figma answers as deleted, and an ID
// omitted from the response stays unknown rather than being treated as deleted.
export async function fetchNodeExistence(
  fileKey: string,
  version: string,
  ids: string[],
  token: string,
): Promise<Map<string, NodeExistence>> {
  const existence = new Map<string, NodeExistence>()
  // Shallow depth=1 existence probes stay small enough to batch 50 IDs per request.
  await forEachBatch(ids, 50, async (batch) => {
    const query = new URLSearchParams({ ids: batch.join(","), version, depth: "1" })
    const data = await get(
      `files/${encodeURIComponent(fileKey)}/nodes?${query}`,
      ExistingNodesSchema,
      token,
    )
    for (const id of batch) {
      if (!data.nodes || !Object.hasOwn(data.nodes, id)) {
        existence.set(id, "unknown")
      } else if (data.nodes[id]?.document) {
        existence.set(id, "exists")
      } else if (data.nodes[id] === null || data.nodes[id]?.document === null) {
        existence.set(id, "deleted")
      } else {
        existence.set(id, "unknown")
      }
    }
  })
  return existence
}

export async function fetchFileComments(fileKey: string, token: string): Promise<FigmaComment[]> {
  const data = await get(`files/${fileKey}/comments`, CommentsResponseSchema, token)
  return data.comments.map((comment) => ({
    id: comment.id,
    parentId: comment.parent_id?.trim() ? comment.parent_id : null,
    nodeId: comment.client_meta?.node_id ?? null,
    author: comment.user?.handle ?? "",
    createdAt: comment.created_at,
    resolvedAt: comment.resolved_at ?? null,
    message: comment.message,
    order: comment.order_id ?? "",
  }))
}

// The variables a design system calls tokens: a text or boolean variable has no
// value form in the manifest, so it is not one.
type LocalVariable = z.infer<typeof LocalVariableSchema>
const TOKEN_VARIABLE_TYPES = new Set(["COLOR", "FLOAT"])

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : null
}

function colorValue(rgb: Record<string, unknown>): string | null {
  const channel = (name: string, fallback: number): number | null => {
    const raw = rgb[name]
    const value = typeof raw === "number" ? raw : fallback
    if (!Number.isFinite(value) || value < 0 || value > 1) return null
    return Math.round(value * 255)
  }
  const [r, g, b, a] = [
    channel("r", Number.NaN),
    channel("g", Number.NaN),
    channel("b", Number.NaN),
    channel("a", 1),
  ]
  if (r === null || g === null || b === null || a === null) return null
  const hex = (value: number): string => value.toString(16).padStart(2, "0")
  const alpha = a === 255 ? "" : hex(a)
  return `#${hex(r)}${hex(g)}${hex(b)}${alpha}`
}

export type FigmaVariables = {
  fileKey: string
  variables: Record<string, string>
  ids: Record<string, string | { key: string; kind: "variable" | "style" }>
  /**
   * Every variable id the file publishes, named. The manifest is keyed by name
   * because it is a contract with the stylesheet; a node's `boundVariables`
   * carries the id, so the parity reader needs the reverse lookup to say which
   * variable a paint or a measured number was bound to.
   */
  variableNames?: Record<string, string>
  /** The published libraries the values come from, for the manifest's provenance. */
  libraries?: string[]
}

/**
 * The local variables in the manifest's textual form — `#rrggbb` for a colour,
 * the number as text for a float — so a live read is curated and compared with
 * exactly the pipeline `update tokens` runs. Aliases resolve to the value they
 * point at; a variable the manifest cannot express is left out rather than
 * reported as drift.
 */
export async function fetchLocalVariables(fileKey: string, token: string): Promise<FigmaVariables> {
  const data = await get(`files/${fileKey}/variables/local`, LocalVariablesResponseSchema, token)
  const collections = data.meta.variableCollections ?? {}
  const byId = data.meta.variables ?? {}

  const modeValue = (variable: LocalVariable): unknown => {
    const mode =
      collections[variable.variableCollectionId]?.defaultModeId ??
      Object.keys(variable.valuesByMode)[0]
    return mode === undefined ? undefined : variable.valuesByMode[mode]
  }
  const resolve = (variable: LocalVariable, seen: Set<string>): unknown => {
    if (seen.has(variable.id) || seen.size > 8) return undefined
    const value = modeValue(variable)
    const entry = record(value)
    if (!entry || entry.type !== "VARIABLE_ALIAS" || typeof entry.id !== "string") return value
    const target = byId[entry.id]
    return target ? resolve(target, new Set([...seen, variable.id])) : undefined
  }
  const textual = (variable: LocalVariable): string | null => {
    const value = resolve(variable, new Set())
    if (variable.resolvedType === "COLOR") {
      const rgb = record(value)
      return rgb ? colorValue(rgb) : null
    }
    if (typeof value === "number" && Number.isFinite(value)) return String(value)
    return null
  }

  // Figma lets two collections hold the same name, and a draft copy is what
  // usually shadows a published one: preferring the published variable keeps
  // the read stable and matching the key the manifest pins.
  const byName = new Map<string, LocalVariable>()
  for (const variable of Object.values(byId)) {
    const prior = byName.get(variable.name)
    if (!prior || (prior.hiddenFromPublishing === true && variable.hiddenFromPublishing !== true))
      byName.set(variable.name, variable)
  }
  const variables: FigmaVariables["variables"] = {}
  const ids: FigmaVariables["ids"] = {}
  // Every variable, whatever its type and whether it is published or not: a
  // paint or a number can be bound to an unpublished draft, and naming it is
  // the point. The read order is the response's; sorting the ids keeps the
  // snapshot's key order reproducible, like the name-sorted `variables`.
  const variableNames: Record<string, string> = {}
  for (const variable of Object.values(byId).sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  ))
    variableNames[variable.id] = variable.name
  const libraries = new Set<string>()
  for (const name of [...byName.keys()].sort()) {
    const variable = byName.get(name)
    if (!variable || !TOKEN_VARIABLE_TYPES.has(variable.resolvedType)) continue
    const value = textual(variable)
    if (value === null) continue
    variables[name] = value
    ids[name] = variable.key?.trim() ? { key: variable.key, kind: "variable" } : `local:${name}`
    const library = collections[variable.variableCollectionId]?.name?.trim()
    if (library) libraries.add(library)
  }
  return { fileKey, variables, ids, variableNames, libraries: [...libraries].sort() }
}

const PUBLISHED_STYLE_KINDS = new Set(["TEXT", "EFFECT"])

function fontText(style: z.infer<typeof StyleNodeSchema>["style"]): string | null {
  if (!style) return null
  const family = style.fontFamily?.trim()
  const name = style.fontStyle?.trim()
  const size = style.fontSize
  const height = style.lineHeightPx
  if (!family || !name || typeof size !== "number" || typeof height !== "number") return null
  // An automatic line height is the one case the file does not author: Figma
  // reports `lineHeightPercent` as a constant 100 in auto mode and the height it
  // draws in `lineHeightPx`, so the ratio is read from the drawn height and
  // written as a percentage. A fixed height is written as a plain number, which
  // is what keeps the two apart on the way back in.
  const lineHeight =
    style.lineHeightUnit === "INTRINSIC_%" && size > 0
      ? `${round2((height / size) * 100)}%`
      : `${round2(height)}`
  return `Font( family: "${family}", style: ${name}, size: ${round2(size)}, weight: ${
    style.fontWeight ?? 400
  }, lineHeight: ${lineHeight}, letterSpacing: ${round2(style.letterSpacing ?? 0)} )`
}

function effectText(effects: z.infer<typeof StyleNodeSchema>["effects"]): string | null {
  const entries = (effects ?? [])
    .filter((effect) => effect.visible !== false)
    .map((effect) => {
      const color = effect.color ? colorValue(effect.color) : null
      if (!color) return null
      return `Effect( type: ${effect.type}, color: ${color}, offset: (${
        effect.offset?.x ?? 0
      }, ${effect.offset?.y ?? 0}), radius: ${round2(effect.radius ?? 0)}, spread: ${
        // Figma omits a zero spread rather than writing it.
        round2(effect.spread ?? 0)
      } )`
    })
    .filter((entry): entry is string => entry !== null)
  return entries.length ? entries.sort().join("; ") : null
}

/**
 * The text and effect styles of the file in the manifest's textual form. A
 * style is a token like a variable: it publishes a key, carries a value, and
 * retires by disappearing — but its value lives on the node it names, so the
 * list is followed by one batched document read.
 *
 * A style whose node carries no readable value is an error rather than a
 * skip: dropping it would report every consumer of it as `removed`.
 */
export async function fetchLocalStyles(fileKey: string, token: string): Promise<FigmaVariables> {
  const data = await get(`files/${fileKey}/styles`, FileStylesResponseSchema, token)
  const styles = (data.meta.styles ?? []).filter((style) =>
    PUBLISHED_STYLE_KINDS.has(style.style_type),
  )
  const variables: FigmaVariables["variables"] = {}
  const ids: FigmaVariables["ids"] = {}
  const byNode = new Map<string, (typeof styles)[number]>()
  for (const style of styles) {
    const nodeId = style.node_id?.trim()
    if (!nodeId)
      throw new Error(`Figma style ${style.name} carries no node id: its value cannot be read`)
    byNode.set(nodeId, style)
  }
  const nodes = [...byNode.keys()]
  for (let start = 0; start < nodes.length; start += 50) {
    const batch = nodes.slice(start, start + 50)
    const query = new URLSearchParams({ ids: batch.join(",") })
    const documents = await get(`files/${fileKey}/nodes?${query}`, StyleNodesResponseSchema, token)
    for (const nodeId of batch) {
      const style = byNode.get(nodeId)
      if (!style) continue
      const document = documents.nodes?.[nodeId]?.document
      const value =
        style.style_type === "TEXT" ? fontText(document?.style) : effectText(document?.effects)
      if (value === null)
        throw new Error(
          `Figma style ${style.name} (${nodeId}) carries no value the manifest expresses`,
        )
      variables[style.name] = value
      ids[style.name] = { key: style.key, kind: "style" }
    }
  }
  return { fileKey, variables, ids }
}

/**
 * Every published token of the file: the local variables and the text and
 * effect styles. Both are curated and compared by one pipeline, so a style
 * drifts and retires exactly like a variable.
 */
export async function fetchLocalTokens(fileKey: string, token: string): Promise<FigmaVariables> {
  const [variables, styles] = await Promise.all([
    fetchLocalVariables(fileKey, token),
    fetchLocalStyles(fileKey, token),
  ])
  return {
    fileKey,
    variables: { ...styles.variables, ...variables.variables },
    ids: { ...styles.ids, ...variables.ids },
    variableNames: variables.variableNames,
    // The styles read names no library: only the variables read does.
    libraries: variables.libraries,
  }
}
