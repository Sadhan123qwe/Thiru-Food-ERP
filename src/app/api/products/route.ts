import { route } from "@/lib/http/route";
import { createProduct, createProductInput, listProducts, productQuery } from "@/modules/products/service";

export const GET = route({ query: productQuery }, ({ actor, query }) => listProducts(actor, query));
export const POST = route({ body: createProductInput, status: 201 }, ({ actor, body }) => createProduct(actor, body));
