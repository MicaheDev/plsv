/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const collection = app.findCollectionByNameOrId("pbc_4177893232")

  // update field
  collection.fields.addAt(2, new Field({
    "help": "",
    "hidden": false,
    "id": "select2238795951",
    "maxSelect": 0,
    "name": "challenge_type",
    "presentable": false,
    "required": true,
    "system": false,
    "type": "select",
    "values": [
      "DEMO",
      "QUIZ_MULTIPLE",
      "REVERSE_QUIZ",
      "MATCHING",
      "FREE_PRACTICE",
      "CURIOSITY",
      "FILL_GLOSS",
      "ORDER_GLOSS",
      "TRIVIA"
    ]
  }))

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("pbc_4177893232")

  // update field
  collection.fields.addAt(2, new Field({
    "help": "",
    "hidden": false,
    "id": "select2238795951",
    "maxSelect": 0,
    "name": "challenge_type",
    "presentable": false,
    "required": true,
    "system": false,
    "type": "select",
    "values": [
      "DEMO",
      "QUIZ_MULTIPLE",
      "REVERSE_QUIZ",
      "MATCHING",
      "FREE_PRACTICE",
      "CURIOSITY"
    ]
  }))

  return app.save(collection)
})
