import GenericPage from "../../../components/GenericPage";
export const dynamic="force-dynamic";
export default async function Page({params}:{params:Promise<{chainId:string,lock:string}>}){const p=await params;return <GenericPage title="Release schedule" subtitle={`Lock ${p.lock.slice(0,18)}… · DEMO schedule`} kind="vest"/>}
