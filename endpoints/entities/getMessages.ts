import type { Context } from "hono"
import { getMessageId, isId } from "@onamea/crdt"
import { isHash, isNameKey, nameKeyToPublicKey } from "@onamea/types"
import type { AppEnv } from "../../lib/env.ts"
import routes from "../routes.ts"

export default async (ctx: Context<AppEnv, typeof routes.GET_ENTITY_MESSAGES>) => {
  const id = ctx.req.param("id")

  if (isId(id) === false) {
    return ctx.json({ error: `Invalid Entity Id: ${id}` }, 400)
  }

  const signedBy = ctx.req.queries("signed-by") ?? []
  const invalidNameKey = signedBy.find(nameKey => isNameKey(nameKey) === false)
  if (invalidNameKey !== undefined) {
    return ctx.json({ error: `Invalid signed-by NameKey: ${invalidNameKey}` }, 400)
  }
  const signerNameKeys = signedBy.filter(isNameKey)

  const excludeMessageIds = ctx.req.queries("exclude-message-id") ?? []
  const invalidMessageId = excludeMessageIds.find(messageId => isHash(messageId) === false)
  if (invalidMessageId !== undefined) {
    return ctx.json({ error: `Invalid Excluded Message Id: ${invalidMessageId}` }, 400)
  }

  const entity = await ctx.get("db").getItemById(id)
  if (entity === undefined) {
    return ctx.json({ error: `No Entity with Id: ${id} found` }, 404)
  }

  const messages = await ctx.get("operationStore").getMessages(id)
  if (signerNameKeys.length === 0 && excludeMessageIds.length === 0) {
    return ctx.json(messages)
  }

  const publicKeys = new Set(signerNameKeys.map(nameKey => nameKeyToPublicKey(nameKey)[2]))
  const excludedMessageIds = new Set(excludeMessageIds)
  const filteredMessages = []
  for (const message of messages) {
    if (publicKeys.size > 0 && publicKeys.has(message.publicKey) === false) continue
    if (excludedMessageIds.has(await getMessageId(message))) continue
    filteredMessages.push(message)
  }
  return ctx.json(filteredMessages)
}
