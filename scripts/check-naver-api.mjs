// Node >=22.13. Run: node --experimental-strip-types scripts/check-naver-api.mjs
import {readNaverCredentials,fetchNaverTrends} from '../lib/naver-api-hub.ts';
try{
 const credentials=readNaverCredentials(process.env);
 if(!credentials)throw Error('NAVER_CLIENT_ID / NAVER_CLIENT_SECRET 환경변수가 필요해요.');
 const response=await fetchNaverTrends(credentials,[{groupName:'원영적 사고',keywords:['원영적 사고','럭키비키']},{groupName:'칠 가이',keywords:['칠가이','chill guy']}]);
 console.log(JSON.stringify({source:'naver',metric:'relative_search_interest',absoluteViews:null,...response},null,2));
}catch(error){console.error(error.message);process.exitCode=1;}
