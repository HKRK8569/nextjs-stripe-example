import { serverApi } from "./api/server-client";
import ProductList from "./components/ProductList";

export default async function Home({ searchParams }: PageProps<"/">) {
  const { after, before } = await searchParams;
  const response = await serverApi.products.$get({ query: { after, before } });
  if (!response.ok) throw new Error("商品一覧を取得できませんでした。");

  return (
    <main>
      <ProductList page={await response.json()} />
    </main>
  );
}
