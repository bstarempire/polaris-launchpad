import GenericPage from "../../../../components/GenericPage";
export const dynamic="force-dynamic";
export default async function Page({params}:{params:Promise<{chainId:string,hash:string}>}){const p=await params;return <GenericPage title="Creation result" subtitle={`DEMO recovery · GIWA Sepolia · ${p.hash.slice(0,18)}…`}/>}
