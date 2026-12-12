import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as fs from "node:fs"
import * as path from "node:path"
import { digestMetadata } from "../../src/digester/Digester.js"
import { parseODataMetadata } from "../../src/parser/XmlParser.js"

const resourceDir = path.resolve(__dirname, "../resource")

describe("V2 Integration", () => {
  it.effect("resolves generated names for V2 metadata without changing legacy casing", () =>
    Effect.gen(function*() {
      const xmlContent = fs.readFileSync(
        path.join(resourceDir, "odata-v2.xml"),
        "utf-8"
      )
      const edmx = yield* parseODataMetadata(xmlContent)
      const dataModel = yield* digestMetadata(edmx)

      const product = dataModel.entityTypes.get("ODataDemo.Product")!
      expect(product.names).toMatchObject({
        editable: "EditableProduct",
        partialEditable: "PartialEditableProduct",
        id: "ProductId",
        queryInterface: "QProduct",
        queryInstance: "qProduct",
        queryFactory: "productQuery"
      })
      expect(product.properties.find((p) => p.odataName === "ID")!.name).toBe("iD")

      expect(dataModel.entitySets.get("Products")!.names).toMatchObject({
        service: "ProductService",
        getAll: "getAllProduct",
        getById: "getByIdProduct"
      })

      const operation = [...dataModel.operations.values()].find((op) => op.odataName === "GetProductsByRating")!
      expect(operation.name).toBe("getProductsByRating")
      expect(operation.paramsTypeName).toBe("GetProductsByRatingParams")
      expect(operation.httpMethod).toBe("GET")
    }))

  it.effect("handles nullable properties correctly", () =>
    Effect.gen(function*() {
      const xmlContent = fs.readFileSync(
        path.join(resourceDir, "odata-v2.xml"),
        "utf-8"
      )
      const edmx = yield* parseODataMetadata(xmlContent)
      const dataModel = yield* digestMetadata(edmx)

      const product = dataModel.entityTypes.get("ODataDemo.Product")!

      // ID should not be nullable (it's a key)
      const idProp = product.properties.find((p) => p.odataName === "ID")!
      expect(idProp.isNullable).toBe(false)
      expect(idProp.isKey).toBe(true)

      // Name should be nullable
      const nameProp = product.properties.find((p) => p.odataName === "Name")!
      expect(nameProp.isNullable).toBe(true)

      // ReleaseDate should not be nullable
      const releaseDateProp = product.properties.find(
        (p) => p.odataName === "ReleaseDate"
      )!
      expect(releaseDateProp.isNullable).toBe(false)

      // DiscontinuedDate should be nullable
      const discontinuedDateProp = product.properties.find(
        (p) => p.odataName === "DiscontinuedDate"
      )!
      expect(discontinuedDateProp.isNullable).toBe(true)
    }))

  it.effect("handles V2 associations correctly", () =>
    Effect.gen(function*() {
      const xmlContent = fs.readFileSync(
        path.join(resourceDir, "odata-v2.xml"),
        "utf-8"
      )
      const edmx = yield* parseODataMetadata(xmlContent)
      const dataModel = yield* digestMetadata(edmx)

      const product = dataModel.entityTypes.get("ODataDemo.Product")!

      // Product -> Category (many-to-one)
      const categoryNav = product.navigationProperties.find(
        (np) => np.odataName === "Category"
      )!
      expect(categoryNav.isCollection).toBe(false)
      expect(categoryNav.targetType).toBe("Category")

      const category = dataModel.entityTypes.get("ODataDemo.Category")!

      // Category -> Products (one-to-many)
      const productsNav = category.navigationProperties.find(
        (np) => np.odataName === "Products"
      )!
      expect(productsNav.isCollection).toBe(true)
      expect(productsNav.targetType).toBe("Product")
    }))
})
