import ManagementList from "./components/ManagementList";
import Menu from "./components/Menu";
import { getProductList } from "./modules/stripe/actions";

export default async function Home({ searchParams }: PageProps<"/">) {
  const page = await getProductList(await searchParams);
  return (
    <main className="space-y-8">
      <Menu active="buy" />
      <ManagementList page={page} type="buy" />
    </main>
  );
}
