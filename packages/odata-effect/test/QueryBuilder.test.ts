import { describe, expect, it } from "@effect/vitest"
import {
  BooleanPath,
  CollectionPath,
  createQueryBuilder,
  createQueryPaths,
  DateTimePath,
  EntityPath,
  FilterExpression,
  NumberPath,
  StringPath
} from "../src/QueryBuilder.js"

describe("QueryBuilder", () => {
  describe("FilterExpression", () => {
    it("combines expressions with AND", () => {
      const expr1 = new FilterExpression("name eq 'John'")
      const expr2 = new FilterExpression("age gt 18")
      const combined = expr1.and(expr2)
      expect(combined.toString()).toBe("(name eq 'John') and (age gt 18)")
    })

    it("combines expressions with OR", () => {
      const expr1 = new FilterExpression("status eq 'active'")
      const expr2 = new FilterExpression("status eq 'pending'")
      const combined = expr1.or(expr2)
      expect(combined.toString()).toBe("(status eq 'active') or (status eq 'pending')")
    })

    it("negates expressions", () => {
      const expr = new FilterExpression("deleted eq true")
      const negated = expr.not()
      expect(negated.toString()).toBe("not (deleted eq true)")
    })
  })

  describe("scalar paths", () => {
    const name = new StringPath("name")
    const age = new NumberPath("age")
    const active = new BooleanPath("active")
    const cases: ReadonlyArray<readonly [string, { toString(): string } | string]> = [
      ["name eq 'John'", name.eq("John")],
      ["name ne 'John'", name.ne("John")],
      ["contains(name,'oh')", name.contains("oh")],
      ["startswith(name,'Jo')", name.startsWith("Jo")],
      ["endswith(name,'hn')", name.endsWith("hn")],
      ["name eq 'O''Brien'", name.eq("O'Brien")],
      ["contains(name,'O''Brien')", name.contains("O'Brien")],
      ["tolower(name) eq 'john'", name.toLower().eq("john")],
      ["toupper(name) eq 'JOHN'", name.toUpper().eq("JOHN")],
      ["trim(name) eq 'John'", name.trim().eq("John")],
      ["name asc", name.asc()],
      ["name desc", name.desc()],
      ["name eq null", name.isNull()],
      ["name ne null", name.isNotNull()],
      ["age eq 25", age.eq(25)],
      ["age ne 25", age.ne(25)],
      ["age gt 18", age.gt(18)],
      ["age ge 18", age.ge(18)],
      ["age lt 65", age.lt(65)],
      ["age le 65", age.le(65)],
      ["age desc", age.desc()],
      ["active eq true", active.isTrue()],
      ["active eq false", active.isFalse()]
    ]
    for (const [expected, actual] of cases) {
      it(`builds ${expected}`, () => expect(actual.toString()).toBe(expected))
    }

    it("uses substringof for V2 contains", () => {
      expect(new StringPath("name", { version: "V2" }).contains("O'B").toString()).toBe("substringof('O''B',name)")
    })
  })

  describe("DateTimePath", () => {
    const path = new DateTimePath("createdAt", { version: "V2" })
    const date = new Date("2024-06-15T10:30:00.000Z")

    it("generates eq filter", () => {
      const filter = path.eq(date).toString()
      expect(filter).toBe("createdAt eq datetime'2024-06-15T10:30:00.000'")
    })

    it("generates gt filter", () => {
      const filter = path.gt(date).toString()
      expect(filter).toBe("createdAt gt datetime'2024-06-15T10:30:00.000'")
    })

    it("generates year extraction", () => {
      const yearPath = path.year()
      expect(yearPath.eq(2024).toString()).toBe("year(createdAt) eq 2024")
    })

    it("generates month extraction", () => {
      const monthPath = path.month()
      expect(monthPath.eq(6).toString()).toBe("month(createdAt) eq 6")
    })

    it("generates day extraction", () => {
      const dayPath = path.day()
      expect(dayPath.eq(15).toString()).toBe("day(createdAt) eq 15")
    })
  })

  describe("CollectionPath", () => {
    interface Item {
      name: StringPath
      value: NumberPath
    }

    const itemPaths: Item = {
      name: new StringPath("name"),
      value: new NumberPath("value")
    }

    const collection = new CollectionPath<Item>("items", () => itemPaths)

    it("generates any filter", () => {
      const filter = collection.any((item) => item.value.gt(100))
      expect(filter.toString()).toBe("items/any(a:a/value gt 100)")
    })

    it("generates all filter", () => {
      const filter = collection.all((item) => item.name.startsWith("Test"))
      expect(filter.toString()).toBe("items/all(a:startswith(a/name,'Test'))")
    })
  })

  describe("QueryBuilder", () => {
    // Define a simple entity type for testing
    interface NestedValue {
      value: number
    }

    interface TestEntity {
      id: string
      name: string
      age: number
      active: boolean
      nested: NestedValue
      nestedItems: ReadonlyArray<NestedValue>
    }

    interface QNestedValue {
      value: NumberPath
    }

    const qNestedValue: QNestedValue = {
      value: new NumberPath("value")
    }

    // Create query paths
    interface QTestEntity {
      id: StringPath
      name: StringPath
      age: NumberPath
      active: BooleanPath
      nested: EntityPath<QNestedValue>
      nestedItems: CollectionPath<QNestedValue>
    }

    const qTestEntity: QTestEntity = {
      id: new StringPath("id"),
      name: new StringPath("name"),
      age: new NumberPath("age"),
      active: new BooleanPath("active"),
      nested: new EntityPath<QNestedValue>("nested", () => qNestedValue),
      nestedItems: new CollectionPath<QNestedValue>("nestedItems", () => qNestedValue)
    }

    it("builds filter query", () => {
      const query = createQueryBuilder<TestEntity, QTestEntity>(qTestEntity)
        .filter((q) => q.name.eq("John"))
        .build()

      expect(query.$filter).toBe("name eq 'John'")
    })

    it("builds multiple filters with AND", () => {
      const query = createQueryBuilder<TestEntity, QTestEntity>(qTestEntity)
        .filter((q) => q.name.eq("John"))
        .filter((q) => q.age.gt(18))
        .build()

      expect(query.$filter).toBe("(name eq 'John') and (age gt 18)")
    })

    it("builds complex filter with AND/OR", () => {
      const query = createQueryBuilder<TestEntity, QTestEntity>(qTestEntity)
        .filter((q) => q.age.gt(18).and(q.age.lt(65)).or(q.active.isFalse()))
        .build()

      expect(query.$filter).toBe(
        "((age gt 18) and (age lt 65)) or (active eq false)"
      )
    })

    it("builds select query", () => {
      const query = createQueryBuilder<TestEntity, QTestEntity>(qTestEntity)
        .select("id", "name", "age")
        .build()

      expect(query.$select).toBe("id,name,age")
    })

    it("builds expand query", () => {
      const query = createQueryBuilder<TestEntity, QTestEntity>(qTestEntity)
        .expand("nested")
        .build()

      expect(query.$expand).toBe("nested")
    })

    it("builds expanding query without nested options", () => {
      const query = createQueryBuilder<TestEntity, QTestEntity>(qTestEntity)
        .expanding("nested", () => {})
        .build()

      expect(query.$expand).toBe("nested")
    })

    it("builds expanding query with nested select", () => {
      const query = createQueryBuilder<TestEntity, QTestEntity>(qTestEntity)
        .expanding("nested", (builder) => builder.select("value"))
        .build()

      expect(query.$expand).toBe("nested($select=value)")
    })

    it("builds expanding query with collection filter ordering and paging", () => {
      const query = createQueryBuilder<TestEntity, QTestEntity>(qTestEntity)
        .expanding("nestedItems", (builder, q) =>
          builder
            .select("value")
            .filter(q.value.gt(10))
            .orderBy(q.value.desc())
            .top(2)
            .skip(1))
        .build()

      expect(query.$expand).toBe("nestedItems($select=value;$filter=value gt 10;$orderby=value desc;$top=2;$skip=1)")
    })

    it("builds nested expanding query", () => {
      interface Responsible {
        name: string
      }

      interface Address {
        street: string
        responsible: Responsible
      }

      interface Person {
        address: Address
      }

      interface QResponsible {
        name: StringPath
      }

      interface QAddress {
        street: StringPath
        responsible: EntityPath<QResponsible>
      }

      interface QPerson {
        address: EntityPath<QAddress>
      }

      const qResponsible: QResponsible = {
        name: new StringPath("name")
      }
      const qAddress: QAddress = {
        street: new StringPath("street"),
        responsible: new EntityPath("responsible", () => qResponsible)
      }
      const qPerson: QPerson = {
        address: new EntityPath("address", () => qAddress)
      }

      const query = createQueryBuilder<Person, QPerson>(qPerson)
        .expanding("address", (builder) =>
          builder
            .select("street")
            .expanding("responsible", (responsibleBuilder) => responsibleBuilder.select("name")))
        .build()

      expect(query.$expand).toBe("address($select=street;$expand=responsible($select=name))")
    })

    it("uses OData path names for selected and expanded TypeScript properties", () => {
      interface RenamedCategory {
        id: string
      }

      interface RenamedEntity {
        productName: string
        category: RenamedCategory
      }

      interface QRenamedCategory {
        id: StringPath
      }

      interface QRenamedEntity {
        productName: StringPath
        category: EntityPath<QRenamedCategory>
      }

      const qRenamedCategory: QRenamedCategory = {
        id: new StringPath("ID")
      }
      const qRenamedEntity: QRenamedEntity = {
        productName: new StringPath("ProductName"),
        category: new EntityPath("Category", () => qRenamedCategory)
      }

      const query = createQueryBuilder<RenamedEntity, QRenamedEntity>(qRenamedEntity)
        .select("productName")
        .expand("category")
        .build()

      expect(query.$select).toBe("ProductName")
      expect(query.$expand).toBe("Category")
    })

    it("uses OData path names for nested expanding TypeScript properties", () => {
      interface RenamedCategory {
        id: string
      }

      interface RenamedEntity {
        category: RenamedCategory
      }

      interface QRenamedCategory {
        id: StringPath
      }

      interface QRenamedEntity {
        category: EntityPath<QRenamedCategory>
      }

      const qRenamedCategory: QRenamedCategory = {
        id: new StringPath("ID")
      }
      const qRenamedEntity: QRenamedEntity = {
        category: new EntityPath("Category", () => qRenamedCategory)
      }

      const query = createQueryBuilder<RenamedEntity, QRenamedEntity>(qRenamedEntity)
        .expanding("category", (builder) => builder.select("id"))
        .build()

      expect(query.$expand).toBe("Category($select=ID)")
    })

    it("builds orderBy query", () => {
      const query = createQueryBuilder<TestEntity, QTestEntity>(qTestEntity)
        .orderBy((q) => q.age.desc())
        .build()

      expect(query.$orderby).toBe("age desc")
    })

    it("builds multiple orderBy", () => {
      const query = createQueryBuilder<TestEntity, QTestEntity>(qTestEntity)
        .orderBy((q) => [q.name.asc(), q.age.desc()])
        .build()

      expect(query.$orderby).toBe("name asc,age desc")
    })

    it("builds top query", () => {
      const query = createQueryBuilder<TestEntity, QTestEntity>(qTestEntity)
        .top(10)
        .build()

      expect(query.$top).toBe(10)
    })

    it("builds skip query", () => {
      const query = createQueryBuilder<TestEntity, QTestEntity>(qTestEntity)
        .skip(20)
        .build()

      expect(query.$skip).toBe(20)
    })

    it("builds complete query", () => {
      const query = createQueryBuilder<TestEntity, QTestEntity>(qTestEntity)
        .filter((q) => q.name.startsWith("J"))
        .filter((q) => q.age.gt(0))
        .select("id", "name", "age")
        .expand("nested")
        .orderBy((q) => q.age.desc())
        .top(10)
        .skip(0)
        .build()

      expect(query.$filter).toBe("(startswith(name,'J')) and (age gt 0)")
      expect(query.$select).toBe("id,name,age")
      expect(query.$expand).toBe("nested")
      expect(query.$orderby).toBe("age desc")
      expect(query.$top).toBe(10)
      expect(query.$skip).toBe(0)
    })
  })
})

describe("QueryBuilder immutability and defaults", () => {
  const paths = { name: new StringPath("Name"), price: new NumberPath("Price") }

  it("returns a new builder from every method, so base queries can be reused", () => {
    const base = createQueryBuilder(paths).filter((q) => q.price.gt(1)).top(5)
    const narrowed = base.filter((q) => q.name.eq("x")).skip(10)
    expect(base.build()).toEqual({ $filter: "Price gt 1", $top: 5 })
    expect(narrowed.build()).toEqual({ $filter: "(Price gt 1) and (Name eq 'x')", $top: 5, $skip: 10 })
  })

  it("formats literals consistently for V4 when no version is given", () => {
    const date = new DateTimePath("At")
    const items = new CollectionPath("Items", () => ({ name: new StringPath("Name") }))
    expect(date.eq(new Date("2024-01-01T00:00:00Z")).toString()).toBe("At eq 2024-01-01T00:00:00.000Z")
    expect(items.any((i) => i.name.contains("x")).toString()).toBe("Items/any(a:contains(a/Name,'x'))")
  })

  it("createQueryPaths passes literal options to every path", () => {
    const q = createQueryPaths<{ Name: string; At: Date }>({ Name: "string", At: "date" }, { version: "V2" })
    expect(q.Name.contains("a").toString()).toBe("substringof('a',Name)")
    expect(q.At.eq(new Date("2024-01-01T00:00:00Z")).toString()).toBe("At eq datetime'2024-01-01T00:00:00.000'")
  })
})
