/** Server-only YouTube Data API helpers. search.list costs 100 quota units; videos.list costs 1. */
const API='https://www.googleapis.com/youtube/v3';
const MEME_WORDS=['밈','짤','쇼츠','shorts','챌린지','유행','패러디','레전드','ㅋㅋ','meme'];
export const youtubeKey=()=>process.env.YOUTUBE_API_KEY?.trim()||null;
type VideoItem={id:string;snippet:{title:string;channelTitle:string;publishedAt:string;categoryId?:string};statistics?:{viewCount?:string;likeCount?:string;commentCount?:string}};
const num=(v?:string)=>{const n=Number(v??0);return Number.isFinite(n)?n:0;};

async function call<T>(path:string,params:Record<string,string>):Promise<T>{
 const key=youtubeKey();if(!key)throw new Error('YOUTUBE_API_KEY가 없어요.');
 const r=await fetch(`${API}/${path}?${new URLSearchParams({...params,key})}`,{signal:AbortSignal.timeout(10000),cache:'no-store'});
 const body=await r.json() as T&{error?:{message?:string}};
 if(!r.ok)throw new Error(`YouTube ${path} 실패: ${body.error?.message??r.status}`);
 return body;
}

export type KeywordCheck={keyword:string;checkedPeriodDays:number;videoCount:number;totalViews:number;totalLikes:number;memeWordMatches:number;likelyMeme:boolean;
 videos:Array<{id:string;title:string;channelTitle:string;views:number;url:string}>};
/** Short videos about the keyword in Korea over the last 7 days, sorted by views. */
export async function checkKeyword(keyword:string):Promise<KeywordCheck>{
 const publishedAfter=new Date(Date.now()-7*86400000).toISOString();
 const search=await call<{items?:Array<{id?:{videoId?:string}}>}>('search',{part:'snippet',type:'video',q:keyword,maxResults:'10',order:'viewCount',publishedAfter,regionCode:'KR',relevanceLanguage:'ko',videoDuration:'short'});
 const ids=(search.items??[]).map(i=>i.id?.videoId).filter((id):id is string=>!!id);
 const empty={keyword,checkedPeriodDays:7,videoCount:0,totalViews:0,totalLikes:0,memeWordMatches:0,likelyMeme:false,videos:[]};
 if(!ids.length)return empty;
 const data=await call<{items?:VideoItem[]}>('videos',{part:'snippet,statistics',id:ids.join(',')});
 const videos=(data.items??[]).map(v=>({id:v.id,title:v.snippet.title,channelTitle:v.snippet.channelTitle,views:num(v.statistics?.viewCount),likes:num(v.statistics?.likeCount),
  memeWords:MEME_WORDS.filter(w=>v.snippet.title.toLowerCase().includes(w)).length}));
 const totalViews=videos.reduce((s,v)=>s+v.views,0),totalLikes=videos.reduce((s,v)=>s+v.likes,0),memeWordMatches=videos.reduce((s,v)=>s+v.memeWords,0);
 return {...empty,videoCount:videos.length,totalViews,totalLikes,memeWordMatches,
  likelyMeme:videos.length>=3&&totalViews>=50000&&memeWordMatches>=2,
  videos:videos.sort((a,b)=>b.views-a.views).slice(0,5).map(v=>({id:v.id,title:v.title,channelTitle:v.channelTitle,views:v.views,url:`https://www.youtube.com/watch?v=${v.id}`}))};
}

/** Korea's most-popular chart: 1 quota unit for up to 50 videos. Titles feed meme discovery. */
export async function popularTitles(max=50):Promise<string[]>{
 const data=await call<{items?:VideoItem[]}>('videos',{part:'snippet',chart:'mostPopular',regionCode:'KR',maxResults:String(Math.min(50,max))});
 return (data.items??[]).map(v=>v.snippet.title).filter(Boolean);
}
