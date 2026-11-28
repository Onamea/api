import type { Context } from "hono"
import type { AppEnv } from "../../lib/env.ts"
import { withMessages } from "../../lib/withMessages.ts"
import routes from "../routes.ts"

export default async (ctx: Context<AppEnv, typeof routes.GET_ENTITIES>) => {
  const entities = (await ctx.get("db").listEntityProjections()).map(({ entity }) => entity)
  return ctx.json(await withMessages(entities, ctx.get("operationStore")))
}
