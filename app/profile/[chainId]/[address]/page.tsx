import GenericPage from "../../../components/GenericPage";
export const dynamic="force-dynamic";
export default async function Page({params}:{params:Promise<{chainId:string,address:string}>}){const p=await params;return <GenericPage title="Creator profile" subtitle={`Public DEMO identity · ${p.address.slice(0,18)}…`}/>}
