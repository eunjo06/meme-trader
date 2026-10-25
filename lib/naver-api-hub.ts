/** Server-side NAVER API HUB client. Never import this module into a client component. */
export const NAVER_TREND_URL='https://naverapihub.apigw.ntruss.com/search-trend/v1/search';
export type NaverCredentials={clientId:string;clientSecret:string};
export type KeywordGroup={groupName:string;keywords:string[]};
export type TrendPoint={period:string;ratio:number};
export type TrendResult={title:string;keywords:string[];data:TrendPoint[]};
export type TrendResponse={startDate:string;endDate:string;timeUnit:'date';results:TrendResult[]};
export type MemeTrend=TrendResult&{anchorScore:number|null;scaledData:Array<{period:string;score:number}>};
export type NaverEnvironment=Record<string,unknown>;
export class NaverApiError extends Error{
 code:string;
 status:number;
 constructor(code:string,message:string,status=502){super(message);this.name='NaverApiError';this.code=code;this.status=status;}
}
export function readNaverCredentials(values:NaverEnvironment):NaverCredentials|null{
 const pairs=[['NAVER_CLIENT_ID','NAVER_CLIENT_SECRET'],['NAVER_API_HUB_CLIENT_ID','NAVER_API_HUB_CLIENT_SECRET'],['NCP_API_KEY_ID','NCP_API_KEY'],['NCP_CLIENT_ID','NCP_CLIENT_SECRET']];
 for(const [id,secret] of pairs){
  if(!values[id]&&!values[secret])continue;
  const clientId=typeof values[id]==='string'?(values[id] as string).trim():'';
  const clientSecret=typeof values[secret]==='string'?(values[secret] as string).trim():'';
  if(!clientId||!clientSecret)throw new NaverApiError('MISSING_CREDENTIALS',`${id}와 ${secret}를 함께 등록해 주세요.`,503);
  return {clientId,clientSecret};
 }
 return null;
}
export function trendDateRange(now=Date.now(),days=30){
 const end=new Date(now+9*3600000);end.setUTCHours(0,0,0,0);end.setUTCDate(end.getUTCDate()-1);
 const start=new Date(end);start.setUTCDate(start.getUTCDate()-days+1);
 return {startDate:start.toISOString().slice(0,10),endDate:end.toISOString().slice(0,10)};
}
function validDate(value:unknown):value is string{
 return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
}
export async function fetchNaverTrends(credentials:NaverCredentials,groups:KeywordGroup[],range=trendDateRange(),fetcher:typeof fetch=fetch):Promise<TrendResponse>{
 if(groups.length<1||groups.length>5||groups.some(g=>!g.groupName.trim()||g.keywords.length<1||g.keywords.length>20||g.keywords.some(k=>!k.trim()))||new Set(groups.map(g=>g.groupName)).size!==groups.length)throw new NaverApiError('INVALID_GROUPS','검색어 그룹은 1~5개, 그룹별 키워드는 1~20개여야 해요.',400);
 if(!validDate(range.startDate)||!validDate(range.endDate)||range.startDate>range.endDate||range.startDate<'2016-01-01')throw new NaverApiError('INVALID_DATES','검색 기간을 확인해 주세요.',400);
 let response:Response;
 try{
  response=await fetcher(NAVER_TREND_URL,{method:'POST',headers:{'Content-Type':'application/json','X-NCP-APIGW-API-KEY-ID':credentials.clientId,'X-NCP-APIGW-API-KEY':credentials.clientSecret},body:JSON.stringify({...range,timeUnit:'date',keywordGroups:groups}),signal:AbortSignal.timeout(10000)});
 }catch{throw new NaverApiError('NETWORK_ERROR','네이버 API에 연결하지 못했어요. 네트워크나 응답 시간을 확인해 주세요.',503);}
 // Do not forward the upstream response body: it can contain internal request details.
 if(!response.ok){
  if(response.status===401||response.status===403)throw new NaverApiError('AUTH_FAILED','네이버 Client ID/Secret과 Search Trend API 사용 권한을 확인해 주세요.',503);
  if(response.status===429)throw new NaverApiError('QUOTA_EXCEEDED','네이버 API 호출 한도 또는 Search Trend API 사용 설정을 확인해 주세요.',503);
  throw new NaverApiError('UPSTREAM_ERROR',`네이버 API 요청에 실패했어요. (HTTP ${response.status})`,502);
 }
 let body:TrendResponse;try{body=await response.json() as TrendResponse;}catch{throw new NaverApiError('INVALID_RESPONSE','네이버 응답이 올바른 JSON이 아니에요.');}
 if(!body||body.startDate!==range.startDate||body.endDate!==range.endDate||body.timeUnit!=='date'||!Array.isArray(body.results)||body.results.length!==groups.length)throw new NaverApiError('INVALID_RESPONSE','네이버 검색 기간이나 결과 수를 확인하지 못했어요.');
 const results=groups.map(group=>{
  const matches=body.results.filter(r=>r?.title===group.groupName);
  if(matches.length!==1||!Array.isArray(matches[0].data)||!Array.isArray(matches[0].keywords))throw new NaverApiError('INVALID_RESPONSE','네이버 검색 결과에 필요한 그룹이 없어요.');
  const result=matches[0],seen=new Set<string>();
  for(const point of result.data){
   if(!point||!validDate(point.period)||point.period<range.startDate||point.period>range.endDate||seen.has(point.period)||!Number.isFinite(point.ratio)||point.ratio<0||point.ratio>100)throw new NaverApiError('INVALID_RESPONSE','네이버 검색지수 값이 올바르지 않아요.');
   seen.add(point.period);
  }
  return {...result,data:[...result.data].sort((a,b)=>a.period.localeCompare(b.period))};
 });
 return {...range,timeUnit:'date',results};
}
/** Compare batches using the SAME reference keyword and date range in every request.
 * anchorScore is calculated, not an absolute search/view count or an original NAVER ratio.
 */
/** Mid-sized on purpose: a huge reference like '네이버' squeezes small memes toward 0. */
export const DEFAULT_ANCHOR_KEYWORD='밈';
export async function fetchAllMemeTrends(credentials:NaverCredentials,groups:KeywordGroup[],range=trendDateRange(),fetcher:typeof fetch=fetch,anchorKeyword=DEFAULT_ANCHOR_KEYWORD){
 const reference:KeywordGroup={groupName:'__meme_reference__',keywords:[anchorKeyword.trim()||DEFAULT_ANCHOR_KEYWORD]};
 if(new Set(groups.map(g=>g.groupName)).size!==groups.length||groups.some(g=>g.groupName===reference.groupName))throw new NaverApiError('INVALID_GROUPS','밈 이름이 중복됐어요.',400);
 const trends:MemeTrend[]=[];
 for(let offset=0;offset<groups.length;offset+=4){
  const batch=groups.slice(offset,offset+4);
  const response=await fetchNaverTrends(credentials,[reference,...batch],range,fetcher);
  const anchor=response.results[0];
  if(anchor.data.length<2)throw new NaverApiError('NO_DATA','기준 검색어의 데이터가 아직 부족해요.',503);
  const anchorMean=anchor.data.reduce((sum,p)=>sum+p.ratio,0)/anchor.data.length;
  if(anchorMean<=0)throw new NaverApiError('NO_DATA','기준 검색어의 검색지수가 0이라 비교할 수 없어요.',503);
  for(const result of response.results.slice(1)){
   const scaledData=result.data.map(p=>({period:p.period,score:p.ratio/anchorMean}));
   trends.push({...result,anchorScore:scaledData.at(-1)?.score??null,scaledData});
  }
 }
 return {source:'naver' as const,metric:'relative_search_interest' as const,absoluteViews:null,...range,referenceKeyword:reference.keywords[0],trends};
}
