import GenericPage from "../../../../components/GenericPage";
export const dynamic="force-dynamic";
export default async function Page({params}:{params:Promise<{module:string,chainId:string,contract:string}>}){const p=await params;return <GenericPage title={`${p.module} program`} subtitle={`Capability unavailable · contract ${p.contract.slice(0,12)}…`} kind="earn"/>}
