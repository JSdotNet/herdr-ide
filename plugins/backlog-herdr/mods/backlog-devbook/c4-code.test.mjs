// node --test c4-code.test.mjs — the C4 view's Code level: C# read into types and uses, the
// generated Mermaid read the same way, the Domain, Application and Everything lenses with their
// tabs, the detail every lens shares, the arrows and the badges, and Backlog's own Work and
// Devbook code read whole.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import {
  TAB_LIMIT, codeDiagram, codeFilesOf, codeFromMermaid, codeTabs, defaultLens, memberOf, membersAt, readCSharp, roleOf, sharedNamespace,
  stripCSharp, tabOwning, typeHeader,
} from "./c4-code.js";
import { badgeWidth } from "./diagram.js";
import { boxWidth } from "./diagram-layout.js";

const SHOP = [
  {
    path: "src/Shop/Orders/Order.cs",
    text: `using Shop.Kernel;
namespace Shop.Orders;

/// <summary>An order { with a brace in a comment }.</summary>
[Serializable]
public sealed class Order : AggregateRoot<Guid>
{
    private readonly List<OrderLine> _lines = new() { };
    public IReadOnlyList<OrderLine> Lines => _lines;
    public Money Total { get; private set; } = Money.Zero;
    public Customer? Buyer { get; init; }
    public OrderState State { get; set; }
    public string Note { get; set; } = "a { brace in a string";

    public Result Add(Product product, int count = 1)
    {
        var line = new OrderLine(product.Id, count);
        if (count > 0) { _lines.Add(line); }
        return Result.Ok();
    }

    internal sealed class Audit { }
}`,
  },
  {
    path: "src/Shop/Orders/OrderLine.cs",
    text: `namespace Shop.Orders
{
    public sealed class OrderLine : IEntity
    {
        public OrderLine(Guid productId, int count) { ProductId = productId; Count = count; }
        public Guid ProductId { get; }
        public int Count { get; }
        public Money Price { get; init; }
    }

    public enum OrderState { Open, Paid }
}`,
  },
  {
    path: "src/Shop/Kernel/Money.cs",
    text: `namespace Shop.Kernel;
public sealed record Money(decimal Amount, string Currency)
{
    public static Money Zero => new(0m, $"EUR{1 + 1}");
    public static Result<Money> Create(decimal amount, string currency) => new Money(amount, currency);
}
public abstract class AggregateRoot<TId> { public TId Id { get; protected set; } = default!; }
public interface IEntity { }
public sealed record Result(bool Ok) { public static Result Ok() => new(true); }`,
  },
  {
    path: "src/Shop/Customers/Customer.cs",
    text: `namespace Shop.Customers;
public sealed class Customer : IAggregateRoot
{
    public string Name { get; set; } = "";
    public Money Credit { get; set; }
}`,
  },
  {
    path: "src/Shop/Catalog/Product.cs",
    text: `namespace Shop.Catalog;
public sealed class Product : IAggregateRoot { public Guid Id { get; } public Money Price { get; set; } }
public readonly record struct Tag(string Name) { public static Result<Tag>? Create(string name) => new Tag(name); }
internal sealed class Cache { private readonly Dictionary<Guid, Product> _items = new(); }
public static class ProductService { public static Product Find(Guid id) => throw new(); }`,
  },
];

const kindOf = (level, from, to) => level.uses.find((u) => u.from === from && u.to === to)?.kind ?? null;

test("comments, preprocessor lines, strings and characters are taken out", () => {
  const out = stripCSharp(`#if DEBUG
var a = "{ x }"; // { y }
var b = @"a ""{"" b"; var c = $"v{(x ? "}" : "{")}w"; var d = '{';
/* { */ var e = """ raw { " """;`);
  assert.ok(!out.includes("DEBUG"));
  assert.equal((out.match(/[{}]/g) ?? []).length, 0);
  assert.match(out, /var e = ""/);
});

test("a type header reads its kind, name, type parameters, positional parameters and base list", () => {
  assert.deepEqual(typeHeader("[Obsolete] public sealed record Money(decimal Amount, string Currency) : IComparable<Money>, IEquatable<Money>"), {
    mods: ["public", "sealed"], kind: "record", name: "Money", typeParams: [], params: "decimal Amount, string Currency", bases: ["IComparable<Money>", "IEquatable<Money>"],
  });
  assert.equal(typeHeader("public abstract class Repo<T, TId> : Base<T>(x) where T : class")?.bases[0], "Base<T>");
  assert.deepEqual(typeHeader("public abstract class Repo<T, TId> where T : class")?.typeParams, ["T", "TId"]);
  assert.equal(typeHeader("public Result Add(Product p)"), null);
});

test("a member reads as a property, a field, a method or a constructor, with its access mark", () => {
  assert.equal(memberOf("public Money Total", { body: "block" })?.line, "+Money Total");
  assert.equal(memberOf("private readonly List<OrderLine> _lines = new()")?.kind, "field");
  assert.equal(memberOf("public IReadOnlyList<OrderLine> Lines => _lines")?.kind, "property");
  assert.equal(memberOf("public Result Add(Product product, int count = 1)", { body: "block" })?.line, "+Add(Product product, int count = 1) Result");
  assert.equal(memberOf("public OrderLine(Guid productId, int count)", { typeName: "OrderLine", body: "block" })?.kind, "constructor");
  assert.equal(memberOf("Task RunAsync()", { inInterface: true })?.access, "public");
  assert.equal(memberOf("int Count { get; }"), null, "the brace never reaches a header");
  assert.equal(memberOf("public static bool operator ==(A a, A b)"), null);
  // A chained constructor's base call is not its parameter list.
  assert.equal(memberOf("public Order(OrderId id) : base(id)", { typeName: "Order", body: "block" })?.line, "+Order(OrderId id)");
  assert.equal(memberOf("private Order(OrderId id, int n) : this(id)", { typeName: "Order", body: "block" })?.kind, "constructor");
  // An initializer's rest after a property's accessors is no member.
  assert.equal(memberOf("= new(Id, \"\", \"\") { Name = x }"), null);
  assert.equal(memberOf("public delegate void Changed(Order o)"), null);
  assert.equal(memberOf("public (Money Total, int Count) Summary", { body: "block" })?.line, "+(Money Total, int Count) Summary");
  assert.equal(memberOf("int IAuditable.Version", { body: "block" })?.name, "IAuditable.Version");
  assert.equal(memberOf("private int a, b"), null);
});

test("a base list names the role, a root marker winning", () => {
  assert.equal(roleOf(["global::Shop.Kernel.AggregateRoot<Guid>"]), "root");
  assert.equal(roleOf(["global::Kernel.ImmutableAggregateRoot<Order, Guid>"]), "root");
  assert.equal(roleOf(["IEquatable<X>", "IValueObject"]), "none", "the retired value-object markers are not read");
  assert.equal(roleOf(["ValueObject"]), "none");
  assert.equal(roleOf(["Entity<Guid>", "IAggregateRoot"]), "root");
  assert.equal(roleOf(["IDisposable"]), "none");
});

test("a value object is a record or record struct with a static Create returning Result of itself", () => {
  const roleIn = (text) => readCSharp([{ path: "x.cs", text: `namespace X; ${text}` }]).types.find((t) => t.name === "V")?.role;
  assert.equal(roleIn("public sealed record V(int A) { public static Result<V> Create(int a) => new V(a); }"), "valueObject");
  assert.equal(roleIn("public readonly record struct V(int A) { public static global::K.Result<X.V>? Create(int a) => new V(a); }"), "valueObject");
  assert.equal(roleIn("public record class V { public static Result<V> Create() => new V(); }"), "valueObject");
  assert.equal(roleIn("public sealed class V { public static Result<V> Create() => new V(); }"), "none", "a class is not");
  assert.equal(roleIn("public sealed record V { public Result<V> Create() => this; }"), "none", "an instance Create is not");
  assert.equal(roleIn("public sealed record V { public static Result<W> Create() => default; }"), "none", "a Create of another type is not");
  assert.equal(roleIn("public sealed record V { public static V Create() => new V(); }"), "none", "a Create without Result is not");
  assert.equal(roleIn("public record struct V { public static Result<V?> Create() => default; }"), "none", "a Result of the nullable self is not");
  assert.equal(roleIn("public sealed record V : IValueObject { }"), "none", "the retired marker is not read");
  assert.equal(roleIn("public sealed record V : IEntity { public static Result<V> Create() => new V(); }"), "entity", "a marker wins");
});

test("C# reads into types with their namespace, visibility, nesting, role and members", () => {
  const level = readCSharp(SHOP);
  const byId = new Map(level.types.map((t) => [t.id, t]));
  const order = byId.get("Shop.Orders.Order");
  assert.equal(order.role, "root");
  assert.equal(order.namespace, "Shop.Orders");
  assert.equal(order.stereotype, "«aggregate root» : AggregateRoot<Guid>");
  assert.deepEqual(order.publicMembers, ["+IReadOnlyList<OrderLine> Lines", "+Money Total", "+Customer? Buyer", "+OrderState State", "+string Note", "+Add(Product product, int count = 1) Result"]);
  assert.ok(order.allMembers.includes("-List<OrderLine> _lines"));
  const audit = byId.get("Shop.Orders.Order.Audit");
  assert.equal(audit.isNested, true);
  assert.equal(audit.isPublic, false);
  assert.equal(byId.get("Shop.Orders.OrderState").isEnum, true);
  assert.equal(byId.get("Shop.Kernel.Money").role, "valueObject");
  assert.deepEqual(byId.get("Shop.Kernel.Money").publicMembers.slice(0, 2), ["+decimal Amount", "+string Currency"]);
  assert.equal(byId.get("Shop.Kernel.AggregateRoot`1").name, "AggregateRoot<TId>");
  assert.equal(byId.get("Shop.Catalog.Cache").isPublic, false);
  assert.deepEqual(byId.get("Shop.Orders.Order").files, ["src/Shop/Orders/Order.cs"]);
});

test("a use is inherits, then holds, then references, the strongest kept", () => {
  const level = readCSharp(SHOP);
  assert.equal(kindOf(level, "Shop.Orders.Order", "Shop.Kernel.AggregateRoot`1"), "inherits");
  assert.equal(kindOf(level, "Shop.Orders.Order", "Shop.Orders.OrderLine"), "holds");
  assert.equal(kindOf(level, "Shop.Orders.Order", "Shop.Kernel.Money"), "holds");
  assert.equal(kindOf(level, "Shop.Orders.Order", "Shop.Customers.Customer"), "holds");
  assert.equal(kindOf(level, "Shop.Orders.Order", "Shop.Catalog.Product"), "references");
  assert.equal(kindOf(level, "Shop.Orders.Order", "Shop.Kernel.Result"), "references");
  assert.equal(kindOf(level, "Shop.Orders.Order", "Shop.Orders.Order"), null, "no use of itself");
  assert.equal(kindOf(level, "Shop.Catalog.Cache", "Shop.Catalog.Product"), "holds", "a type argument of a held type is held");
});

test("a partial type's parts merge into one type", () => {
  const level = readCSharp([
    { path: "a/A.cs", text: "namespace N; public partial class A : IAggregateRoot { public B First { get; } }" },
    { path: "a/A.More.cs", text: "namespace N; partial class A { public int Count { get; } } public class B { }" },
  ]);
  const a = level.types.find((t) => t.id === "N.A");
  assert.deepEqual(a.files, ["a/A.cs", "a/A.More.cs"]);
  assert.deepEqual(a.publicMembers, ["+B First", "+int Count"]);
  assert.equal(a.role, "root");
  assert.equal(level.types.filter((t) => t.id === "N.A").length, 1);
});

test("the lens opens on Domain when a base list names a marker, else Application", () => {
  assert.equal(defaultLens(readCSharp(SHOP)), "domain");
  assert.equal(defaultLens(readCSharp([{ path: "x.cs", text: "namespace X; public class Plain { }" }])), "application");
  assert.equal(defaultLens({ types: [], uses: [] }), "application");
});

test("Domain gives a tab per root holding what it owns, other roots as stubs, then Shared and Unowned", () => {
  const level = readCSharp(SHOP);
  const tabs = codeTabs(level, "domain", "public");
  assert.deepEqual(tabs.map((t) => t.title), ["Product", "Customer", "Order", "Shared", "Unowned"]);
  const order = tabs.find((t) => t.title === "Order");
  const drawn = (tab) => tab.types.map((x) => `${x.type.name}${x.stub ? " (stub)" : ""}`);
  // Money is held by three aggregates, so it is Shared's and a stub here; Customer is another root.
  assert.deepEqual(drawn(order), ["Customer (stub)", "Money (stub)", "Order", "OrderLine", "OrderState"]);
  assert.ok(order.uses.every((u) => u.kind === "holds" || u.kind === "inherits"));
  assert.ok(!order.uses.some((u) => u.to === "Shop.Orders.OrderState"), "never an arrow into an enum");
  assert.deepEqual(order.types.find((x) => x.type.name === "Order").referenced, ["Product", "AggregateRoot<TId>", "Result", "OrderState"], "the base outside the tab and the enum are counted, not drawn");
  assert.deepEqual(drawn(tabs.find((t) => t.title === "Shared")), ["Money"]);
  assert.deepEqual(drawn(tabs.find((t) => t.title === "Unowned")), ["Tag"]);
  assert.equal(tabOwning(tabs, "Shop.Kernel.Money"), "shared");
});

test("Application gives the other types a tab per namespace, titled less the shared part", () => {
  const level = readCSharp(SHOP);
  const tabs = codeTabs(level, "application", "public");
  assert.deepEqual(tabs.map((t) => [t.title, t.fullTitle]), [["Catalog", "Shop.Catalog"], ["Kernel", "Shop.Kernel"]], "the Orders types are all the domain's");
  assert.deepEqual(tabs[0].types.map((x) => x.type.name), ["ProductService"], "Cache is internal: drawn at All alone");
  assert.deepEqual(codeTabs(level, "application", "all")[0].types.map((x) => x.type.name), ["Cache", "ProductService"]);
  assert.equal(sharedNamespace(["A.B.C", "A.B.D"]), "A.B");
  assert.equal(sharedNamespace(["A.B", "A.B.C"]), "A");
  assert.equal(sharedNamespace(["A", ""]), "");
});

test("Everything is one tab of every type the detail shows and every use", () => {
  const level = readCSharp(SHOP);
  const [all] = codeTabs(level, "everything", "all");
  assert.equal(all.id, "everything");
  assert.equal(all.types.length, level.types.length);
  assert.ok(all.uses.some((u) => u.kind === "references"));
  assert.ok(codeTabs(level, "everything", "public")[0].types.every((x) => x.type.isPublic && !x.type.isNested));
});

test("the detail is the members a box shows, the same for every lens", () => {
  const level = readCSharp(SHOP);
  const order = level.types.find((t) => t.name === "Order");
  assert.deepEqual(membersAt(order, "names"), []);
  assert.equal(membersAt(order, "public").length, 6);
  assert.ok(membersAt(order, "all").length > 6);
  for (const lens of ["domain", "application", "everything"]) {
    for (const tab of codeTabs(level, lens, "names")) {
      assert.ok(codeDiagram(tab, "names").boxes.every((b) => (b.lines ?? []).length === 0), `${lens} draws names alone`);
    }
  }
});

test("a tab's diagram draws arrows for holding and inheriting and a badge for every other use", () => {
  const level = readCSharp(SHOP);
  const tab = codeTabs(level, "domain", "public").find((t) => t.title === "Order");
  const d = codeDiagram(tab, "public");
  const box = (name) => d.boxes.find((b) => b.title === name);
  assert.equal(box("Order").badge, "4");
  assert.equal(box("Order").border, "accent");
  assert.equal(box("Money").border, "dashed");
  assert.equal(box("OrderLine").badge, "1", "IEntity, a base no tab of Order draws");
  assert.ok(d.connectors.some((c) => c.label === undefined), "a holding arrow is bare");
  assert.equal(d.connectors.length, tab.uses.length);
  const long = codeDiagram({ ...tab, types: [{ type: { ...tab.types[2].type, publicMembers: Array.from({ length: 20 }, (_, i) => `+int F${i}`) }, stub: false, referenced: [] }], uses: [] }, "public");
  assert.equal(long.boxes[0].lines.length, 12);
  assert.deepEqual(long.boxes[0].lines.at(-1), { text: "+ 9 more", muted: true });
  // The badge sits on the title line, which widens to hold it.
  const title = "A rather long type name here";
  assert.ok(boxWidth({ title, badge: "12" }) > boxWidth({ title }));
  assert.equal(badgeWidth(undefined), 0);
});

test("the generated Mermaid reads as a level: stereotypes as roles, compositions and associations as holds", () => {
  const level = codeFromMermaid(`classDiagram
    class Plan {
        <<aggregate root>>
        +IReadOnlyList~Item~ Items
        -int secret
    }
    class Item {
        <<entity>>
        +string Title
    }
    class When {
        <<value object>>
    }
    class Kind {
        <<enumeration>>
        A
    }
    Plan "1" *-- "many" Item : Items
    Item "1" --> "1" When : Window
    Item ..> Kind
    Base <|-- Plan`, "code/x.mmd");
  assert.equal(defaultLens(level), "domain");
  const plan = level.types.find((t) => t.id === "Plan");
  assert.deepEqual(plan.publicMembers, ["+IReadOnlyList<Item> Items"]);
  assert.equal(plan.allMembers.length, 2);
  assert.deepEqual(plan.files, ["code/x.mmd"]);
  assert.equal(kindOf(level, "Plan", "Item"), "holds");
  assert.equal(kindOf(level, "Item", "When"), "holds");
  assert.equal(kindOf(level, "Item", "Kind"), "references");
  assert.equal(kindOf(level, "Plan", "Base"), "inherits");
  const tabs = codeTabs(level, "domain", "public");
  assert.deepEqual(tabs.map((t) => t.title), ["Plan"]);
  assert.deepEqual(tabs[0].types.map((x) => x.type.id), ["Plan", "Item", "When"]);
});

// Backlog's own code, read as the view reads it: the files git lists under the chapters' `code`.
const ROOT = new URL("../../../../", import.meta.url);
function own(paths) {
  const listed = execFileSync("git", ["-C", ROOT.pathname.replace(/^\/([A-Za-z]:)/, "$1"), "ls-files", "--", ...paths], { encoding: "utf8" })
    .split(/\r?\n/).filter((f) => f.endsWith(".cs"));
  return listed.map((path) => ({ path, text: readFileSync(new URL(path, ROOT), "utf8") }));
}

test("Backlog's Work code opens on Domain with a tab per aggregate root and an Application picker", () => {
  const level = readCSharp(own(["src/Modules/Work"]));
  assert.equal(defaultLens(level), "domain");
  const domain = codeTabs(level, "domain", "public").map((t) => t.title);
  for (const root of ["Goal", "Impediment", "RoadmapPlan", "TaskItem"]) assert.ok(domain.includes(root), `${root} has a tab: ${domain.join(", ")}`);
  const application = codeTabs(level, "application", "public");
  assert.ok(application.length > TAB_LIMIT, `Application has ${application.length} tabs, a picker`);
  const [everything] = codeTabs(level, "everything", "names");
  const d = codeDiagram(codeTabs(level, "domain", "public").find((t) => t.title === "TaskItem"), "public");
  assert.ok(d.boxes.length > 1);
  assert.ok(everything.types.length > 100);
});

test("Backlog's generated Work code view reads the same roots", () => {
  const text = readFileSync(new URL(".devbook/arc42/c4/generated/code/backlog.desktop.work.mmd", ROOT), "utf8");
  const tabs = codeTabs(codeFromMermaid(text), "domain", "public").map((t) => t.title);
  assert.deepEqual(tabs.slice(0, 4), ["Goal", "Impediment", "RoadmapPlan", "TaskItem"]);
});

test("Code reads an element's C# out of the listing the view already made", () => {
  const listed = [
    "src/Shop/Orders/Order.cs", "src/Shop/Orders/obj/Generated.cs", "src/Shop/Orders/README.md",
    "src/Shop/OrdersTests/OrderTests.cs", "src/Shop/Kernel/Money.cs", "src/Shop/Orders/bin/Debug/X.cs",
  ];
  assert.deepEqual(codeFilesOf(listed, ["src/Shop/Orders/"]), ["src/Shop/Orders/Order.cs"]);
  assert.deepEqual(codeFilesOf(listed, ["src/Shop/Orders", "src/Shop/Kernel/Money.cs"]), ["src/Shop/Orders/Order.cs", "src/Shop/Kernel/Money.cs"]);
  assert.deepEqual(codeFilesOf(listed, []), []);
});

test("a name in two namespaces resolves through the file's using directives, else stays unresolved", () => {
  const money = [
    { path: "Billing/Money.cs", text: "namespace Billing; public record Money(decimal Amount);" },
    { path: "Shipping/Money.cs", text: "namespace Shipping; public record Money(decimal Weight);" },
  ];
  const usesOf = (level, from) => level.uses.filter((u) => u.from === from).map((u) => `${u.kind} ${u.to}`);

  const imported = readCSharp([...money, { path: "Shop/Order.cs", text: "using Billing;\nnamespace Shop.Orders;\npublic class Order { public Money Total { get; init; } }" }]);
  assert.deepEqual(usesOf(imported, "Shop.Orders.Order"), ["holds Billing.Money"]);

  const nested = readCSharp([...money, { path: "Shop/Order.cs", text: "namespace Shop { using Billing; namespace Orders { public class Order { public Money Total { get; init; } } } }" }]);
  assert.deepEqual(usesOf(nested, "Shop.Orders.Order"), ["holds Billing.Money"]);

  const global = readCSharp([...money, { path: "Usings.cs", text: "global using Shipping;" }, { path: "Shop/Order.cs", text: "namespace Shop.Orders;\npublic class Order { public Money Total { get; init; } }" }]);
  assert.deepEqual(usesOf(global, "Shop.Orders.Order"), ["holds Shipping.Money"]);

  const none = readCSharp([...money, { path: "Shop/Order.cs", text: "using static Billing.Money;\nusing M = Shipping.Money;\nnamespace Shop.Orders;\npublic class Order { public Money Total { get; init; } }" }]);
  assert.deepEqual(usesOf(none, "Shop.Orders.Order"), []);

  const both = readCSharp([...money, { path: "Shop/Order.cs", text: "using Billing;\nusing Shipping;\nnamespace Shop.Orders;\npublic class Order { public Money Total { get; init; } }" }]);
  assert.deepEqual(usesOf(both, "Shop.Orders.Order"), []);
});
