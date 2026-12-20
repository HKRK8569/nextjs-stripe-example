import ProductList from "./components/ProductList";
import { getProductList } from "./modules/stripe/actions";

export default async function Home({ searchParams }: PageProps<"/">) {
  const page = await getProductList(await searchParams);
  return (
    <main>
      <ProductList page={page} />
    </main>
  );
}
