export default {
  GET_ENTITIES: "/entities",
  GET_ENTITY_BY_ID: "/entities/id/:id",
  GET_ENTITY_MESSAGES: "/entities/id/:id/messages",
  GET_IDENTITIES: "/identities",
  GET_IDENTITY_BY_ID: "/identities/id/:id",
  GET_IDENTITIES_BY_SUBKEY: "/identities/subkey/:id",
  GET_IDENTITIES_BY_NAME: "/identities/name/:name",
  GET_ITEMS: "/items",
  GET_ITEM_BY_ID: "/items/id/:id",
  GET_MESSAGE_BY_ID: "/messages/id/:messageId",
  GET_SEARCH: "/search/:term",
  GET_ME: "/me",
  POST: "/"
} as const
