import { Hono } from "hono"
import type { AppEnv } from "./lib/env.ts"
import { createWorkersKv } from "./lib/db/workersKv.ts"
import { createOperationStore } from "./lib/db/operationStore.ts"
import routes from "./endpoints/routes.ts"
import CORS from "./endpoints/middleware/CORS.ts"
import errorHandling from "./endpoints/middleware/errorHandling.ts"
import getAll from "./endpoints/identitites/getAll.ts"
import getById from "./endpoints/identitites/getById.ts"
import getByName from "./endpoints/identitites/getByName.ts"
import getBySubKey from "./endpoints/identitites/getBySubKey.ts"
import getMe from "./endpoints/me/get.ts"
import post from "./endpoints/messages/post.ts"
import getMessages from "./endpoints/messages/get.ts"
import getAllEntities from "./endpoints/entities/getAll.ts"
import getEntityById from "./endpoints/entities/getById.ts"
import getEntityMessages from "./endpoints/entities/getMessages.ts"
import getAllItems from "./endpoints/items/getAll.ts"
import getItemById from "./endpoints/items/getById.ts"
import search from "./endpoints/search/getByTerm.ts"

const app = new Hono<AppEnv>()

app.use("*", CORS)
app.use("*", async (ctx, next) => {
  ctx.set("db", createWorkersKv(ctx.env.ENTITY_PROJECTIONS_KV))
  ctx.set("operationStore", createOperationStore(ctx.env.OPERATION_STORE))
  await next()
})
app.onError(errorHandling)

// GET /entities
app.get(routes.GET_ENTITIES, getAllEntities)

// GET /entities/id/{id}
app.get(routes.GET_ENTITY_BY_ID, getEntityById)

// GET /identities
app.get(routes.GET_IDENTITIES, getAll)

// GET /identities/id/{id}
app.get(routes.GET_IDENTITY_BY_ID, getById)

// GET /identities/subkey/{id}
app.get(routes.GET_IDENTITIES_BY_SUBKEY, getBySubKey)

// GET /identities/name/{name}
app.get(routes.GET_IDENTITIES_BY_NAME, getByName)

// GET /items
app.get(routes.GET_ITEMS, getAllItems)

// GET /items/id/{id}
app.get(routes.GET_ITEM_BY_ID, getItemById)

// GET /search/{term}
app.get(routes.GET_SEARCH, search)

// GET /me
app.get(routes.GET_ME, getMe)

// GET /messages/id/{messageId}
app.get(routes.GET_MESSAGE_BY_ID, getMessages)

// GET /entities/id/{id}/messages
app.get(routes.GET_ENTITY_MESSAGES, getEntityMessages)

// POST /
app.post(routes.POST, post)

export default app
