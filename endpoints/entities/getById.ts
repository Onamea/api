import type { Context } from "hono"
import { isId } from "@onamea/crdt"
import type { AppEnv } from "../../lib/env.ts"
import { withMessage } from "../../lib/withMessages.ts"
import routes from "../routes.ts"

export default async (ctx: Context<AppEnv, typeof routes.GET_ENTITY_BY_ID>) => {
  const id = ctx.req.param("id")

  if (isId(id) === false) {
    return ctx.json({ error: `Invalid Entity Id: ${id}` }, 400)
  }

  const entity = await ctx.get("db").getEntityById(id)
  if (entity === undefined) {
    return ctx.json({ error: `No Entity with Id: ${id} found` }, 404)
  }

  return ctx.json(await withMessage(entity, ctx.get("operationStore")))
}
