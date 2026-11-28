import { createHash } from "node:crypto"
import type { FingerprintDisplay, Name, NameKey } from "@onamea/types"
import { fingerprintDisplayStartsWith, nameKeyToFingerprintDisplay, parseNameKey } from "@onamea/types"
import type { Id, Identity, Item, Message, MessageId } from "@onamea/crdt"
import { buildItemFromOperations, getMessageId, isId } from "@onamea/crdt"
import type { KVNamespace } from "@cloudflare/workers-types"

export type WorkersKVNamespace = KVNamespace

export type EntityProjection = { isIdentity: true; entity: Identity } | { isIdentity: false; entity: Item }

const IDENTITY_INDEX_PREFIX = "identity-index/"
const IDENTITY_SUBKEY_INDEX_PREFIX = "identity-subkey-index/"
const MESSAGE_INDEX_PREFIX = "message-index/"
const ENTITY_PROJECTION_PREFIX = "entity-projections/"
const PAGE_SIZE = 1000

const hash = (value: string): string => createHash("sha256").update(value, "utf8").digest("hex")

const identityIndexPrefix = (name?: Name): string =>
  name === undefined ? IDENTITY_INDEX_PREFIX : `${IDENTITY_INDEX_PREFIX}${hash(name)}/`

const identityIndexKey = (name: Name, id: NameKey): string => `${identityIndexPrefix(name)}${hash(id)}`

const identitySubKeyIndexPrefix = (subKeyId: NameKey): string => `${IDENTITY_SUBKEY_INDEX_PREFIX}${hash(subKeyId)}/`

const identitySubKeyIndexKey = (subKeyId: NameKey, identityId: NameKey): string =>
  `${identitySubKeyIndexPrefix(subKeyId)}${hash(identityId)}`

const entityProjectionKey = (id: Id): string => `${ENTITY_PROJECTION_PREFIX}${hash(id)}`
const messageIndexKey = (id: MessageId): string => `${MESSAGE_INDEX_PREFIX}${id}`

const getSubKeyIds = (projection?: EntityProjection): NameKey[] =>
  projection?.isIdentity === true ? [...new Set((projection.entity.subKeys ?? []).map(({ id }) => id))] : []

const listValues = async <T>(kv: WorkersKVNamespace, prefix: string): Promise<T[]> => {
  const values: T[] = []
  let cursor: string | undefined

  do {
    const page = await kv.list({ prefix, limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) })
    const pageValues = await Promise.all(page.keys.map(({ name }) => kv.get(name, "json")))
    for (const value of pageValues) {
      if (value !== null) values.push(value as T)
    }
    cursor = page.list_complete ? undefined : page.cursor
    if (!page.list_complete && cursor === undefined) {
      throw new Error("Workers KV list response is missing a cursor")
    }
  } while (cursor !== undefined)

  return values
}

export const createWorkersKv = (kv: WorkersKVNamespace) => {
  const readProjection = async (id: Id): Promise<EntityProjection | undefined> =>
    (await kv.get<EntityProjection>(entityProjectionKey(id), "json")) ?? undefined

  const writeProjection = async (id: Id, projection: EntityProjection): Promise<void> => {
    if (projection.isIdentity === false) {
      await kv.put(entityProjectionKey(id), JSON.stringify(projection))
      return
    }

    const previous = await readProjection(id)
    const identity = projection.entity
    const [, name] = parseNameKey(identity.id)
    const subKeyIds = getSubKeyIds(projection)
    const revokedSubKeyIds = getSubKeyIds(previous).filter(subKeyId => subKeyIds.includes(subKeyId) === false)

    await Promise.all([
      kv.put(identityIndexKey(name, identity.id), JSON.stringify(identity.id)),
      ...subKeyIds.map(subKeyId => kv.put(identitySubKeyIndexKey(subKeyId, identity.id), JSON.stringify(identity.id))),
      ...revokedSubKeyIds.map(subKeyId => kv.delete(identitySubKeyIndexKey(subKeyId, identity.id)))
    ])
    // Written last so a retry after a failed index update still sees the previous subkeys
    await kv.put(entityProjectionKey(id), JSON.stringify(projection))
  }

  const getProjectionByIdentityIds = async (ids: NameKey[]): Promise<Identity[]> => {
    const projections = await Promise.all(ids.map(async id => await readProjection(id)))
    return projections.flatMap(projection => (projection?.isIdentity === true ? [projection.entity] : []))
  }

  const getProjectionByName = async (name: Name): Promise<Identity[]> => {
    const ids = await listValues<NameKey>(kv, identityIndexPrefix(name))
    return await getProjectionByIdentityIds(ids)
  }

  return {
    projectEntity: writeProjection,

    indexMessages: async (id: Id, messages: Message[]): Promise<void> => {
      await Promise.all(
        messages.map(async message => {
          const messageId = await getMessageId(message)
          await kv.put(messageIndexKey(messageId), id)
        })
      )
    },

    getEntityIdByMessageId: async (id: MessageId): Promise<Id | undefined> =>
      (await kv.get(messageIndexKey(id), "text")) ?? undefined,

    listEntityProjections: async (): Promise<EntityProjection[]> =>
      await listValues<EntityProjection>(kv, ENTITY_PROJECTION_PREFIX),

    getEntityById: async (id: Id): Promise<Identity | Item | undefined> => (await readProjection(id))?.entity,

    listIdentities: async (): Promise<Identity[]> => {
      const ids = await listValues<NameKey>(kv, identityIndexPrefix())
      return await getProjectionByIdentityIds(ids)
    },

    findIdentitiesBySubKey: async (subKeyId: NameKey): Promise<Identity[]> => {
      const ids = await listValues<NameKey>(kv, identitySubKeyIndexPrefix(subKeyId))
      return await getProjectionByIdentityIds(ids)
    },

    getIdentityById: async (id: NameKey): Promise<Identity | undefined> => {
      const projection = await readProjection(id)
      return projection?.isIdentity === true ? projection.entity : undefined
    },

    findIdentitiesByName: async (name: Name, fingerprintDisplaySuffix?: FingerprintDisplay): Promise<Identity[]> => {
      const identities = await getProjectionByName(name)
      if (fingerprintDisplaySuffix === undefined) return identities

      const matching: Identity[] = []
      for (const identity of identities) {
        const fingerprintDisplay = await nameKeyToFingerprintDisplay(identity.id)
        if (fingerprintDisplayStartsWith(fingerprintDisplay, fingerprintDisplaySuffix)) {
          matching.push(identity)
        }
      }
      return matching
    },

    search: async (term: string): Promise<EntityProjection[]> => {
      const normalizedTerm = term.toLowerCase()
      const projections = await listValues<EntityProjection>(kv, ENTITY_PROJECTION_PREFIX)
      return projections.filter(
        ({ entity, isIdentity }) =>
          entity.id.toLowerCase().includes(normalizedTerm) ||
          entity.body?.toLowerCase().includes(normalizedTerm) === true ||
          (isIdentity && entity.displayName?.toLowerCase().includes(normalizedTerm) === true)
      )
    },

    getItemById: async (id: Id): Promise<Item | undefined> => {
      if (isId(id) === false) throw new Error("Invalid Id")
      const projection = await readProjection(id)
      if (projection !== undefined) {
        return projection.isIdentity
          ? await buildItemFromOperations(projection.entity.operations, id)
          : projection.entity
      }
      return undefined
    }
  }
}
