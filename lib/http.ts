export const noStore={'Cache-Control':'no-store'};
/** Browser writes must come from this site. */
export function crossSite(request:Request){
 const origin=request.headers.get('origin');
 return (!!origin&&origin!==new URL(request.url).origin)||request.headers.get('sec-fetch-site')==='cross-site';
}
export const json=(body:unknown,status=200)=>Response.json(body,{status,headers:noStore});
export function serverError(e:unknown,fallback:string){
 const message=e instanceof Error&&(e.name==='NaverApiError'||e.name==='StoreUnavailableError')?e.message:fallback;
 if(!(e instanceof Error&&e.name==='NaverApiError'))console.error(fallback,e);
 return json({error:message},503);
}
