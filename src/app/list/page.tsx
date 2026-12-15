import ListForm from "../components/ListForm";
import ManagementList from "../components/ManagementList";
import Menu from "../components/Menu";
import { getProductList } from "../modules/stripe/actions";

export default async function List({ searchParams }: PageProps<"/list">) {
  const page = await getProductList(await searchParams);

  return (
    <main className="space-y-8">
      <Menu active="list" />
      <ListForm />
      <ManagementList page={page} type="delete" />
    </main>
  );
}
