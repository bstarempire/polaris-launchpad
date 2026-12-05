import GenericPage from "../../../components/GenericPage";
export const dynamic="force-dynamic";
export default async function Page({params}:{params:Promise<{chainId:string,token:string}>}){const p=await params;return <GenericPage title="Launch manager" subtitle={`DEMO manager · token ${p.token.slice(0,12)}…`} kind="creator"/>}
