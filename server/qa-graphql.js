// A small GraphQL API with queries, variables, mutations, errors and schema introspection.
import { buildSchema, graphql } from "graphql";
import { json, b64url, unb64url, enc } from "./qa-util.js";
import { bearerUser } from "./qa-auth.js";

const schema = buildSchema(`
  type Product { id: ID!, name: String!, price: Float!, inStock: Boolean!, tags: [String!]! }
  type Note { id: ID!, text: String!, length: Int! }
  type Query {
    hello(name: String = "Kartly"): String!
    product(id: ID!): Product
    products(search: String, limit: Int = 5): [Product!]!
    echo(value: String!): String!
    note(id: ID!): Note
    me: String!
    slow(seconds: Int = 3): String!
  }
  type Mutation {
    addNote(text: String!): Note!
    fail(message: String = "This mutation always fails"): String
  }
`);

const PRODUCTS = ["Headphones", "Keyboard", "Mouse", "Monitor", "Webcam", "Speaker", "Charger", "Cable"]
  .map((name, i) => ({ id: String(i + 1), name, price: Math.round((i + 1) * 12.5 * 100) / 100, inStock: i !== 3, tags: i % 2 ? ["office"] : ["audio", "office"] }));
// The note id carries its text, so a later query finds it without any storage.
const note = (text) => ({ id: b64url(enc.encode(text)), text, length: text.length });

const root = {
  hello: ({ name }) => "Hello, " + name,
  product: ({ id }) => PRODUCTS.find((p) => p.id === id) || null,
  products: ({ search, limit }) => PRODUCTS.filter((p) => !search || p.name.toLowerCase().includes(search.toLowerCase())).slice(0, Math.max(0, limit)),
  echo: ({ value }) => value,
  note: ({ id }) => { try { return note(new TextDecoder().decode(unb64url(id))); } catch { return null; } },
  me: async (_, context) => {
    const who = await bearerUser(context.authorization);
    if (!who) throw new Error("Not signed in: send a Bearer token");
    return who.sub;
  },
  slow: ({ seconds }) => new Promise((done) => setTimeout(() => done("Waited " + seconds + "s"), Math.min(Math.max(seconds, 0), 30) * 1000)),
  addNote: ({ text }) => note(text.slice(0, 500)),
  fail: ({ message }) => { throw new Error(message); }
};

export async function graphqlReply(request, url, body) {
  let query, variables, operationName;
  if (request.method === "GET") {
    query = url.searchParams.get("query");
    try { variables = JSON.parse(url.searchParams.get("variables") || "null"); } catch { return json(400, { errors: [{ message: "variables is not valid JSON" }] }); }
  } else {
    try { ({ query, variables, operationName } = JSON.parse(new TextDecoder().decode(body))); }
    catch { return json(400, { errors: [{ message: "Send a JSON body with query and variables" }] }); }
    if (typeof variables === "string") { try { variables = JSON.parse(variables || "null"); } catch { return json(400, { errors: [{ message: "variables is not valid JSON" }] }); } }
  }
  if (!query) return json(400, { errors: [{ message: "No query was sent" }] });
  if (query.length > 5000) return json(400, { errors: [{ message: "Query is longer than 5000 characters" }] });
  if (request.method === "GET" && /^\s*mutation\b/.test(query)) return json(405, { errors: [{ message: "Send mutations with POST" }] });
  const result = await graphql({ schema, source: query, rootValue: root, variableValues: variables, operationName, contextValue: { authorization: request.headers.get("authorization") } });
  return json(result.data === undefined ? 400 : 200, result);
}
