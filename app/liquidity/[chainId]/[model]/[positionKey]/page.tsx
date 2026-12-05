import GenericPage from "../../../../components/GenericPage";
export const dynamic="force-dynamic";
export default async function Page({params}:{params:Promise<{chainId:string,model:string,positionKey:string}>}){const p=await params;return <GenericPage title="Liquidity position" subtitle={`${p.model} · ${p.positionKey.slice(0,18)}… · DEMO only`} kind="liquidity"/>}
