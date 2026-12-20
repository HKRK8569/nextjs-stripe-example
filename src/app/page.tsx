import { api } from "@/lib/api-client";
import { app } from "@/server";
import ProductList from "./components/ProductList";

export default async function Home({ searchParams }: PageProps<"/">) {
  const { after, before } = await searchParams;
  // サーバー内では同じHonoルートをHTTP通信なしで呼び出す。
  const response = await api.products.$get(
    { query: { after, before } },
    { fetch: app.request }
  );
  if (!response.ok) throw new Error("商品一覧を取得できませんでした。");

  return (
    <main>
      <ProductList page={await response.json()} />
    </main>
  );
}
