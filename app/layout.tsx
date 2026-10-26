import type {Metadata} from 'next';
import {Analytics} from '@vercel/analytics/next';
import './globals.css';
export const metadata:Metadata={
 title:'밈 거래소',
 description:'요즘 뜨는 밈의 화제성이 곧 가격. 가상 포인트로 밈을 사고팔고 친구와 수익률을 겨뤄 보세요.',
 icons:{icon:'/favicon.svg'},
};
export default function RootLayout({children}:Readonly<{children:React.ReactNode}>){
 return <html lang="ko"><head>
  <link rel="preconnect" href="https://fonts.googleapis.com"/>
  <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin=""/>
  {/* eslint-disable-next-line @next/next/no-page-custom-font */}
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Do+Hyeon&family=IBM+Plex+Sans+KR:wght@400;500;700&family=IBM+Plex+Mono:wght@500;600&display=swap"/>
 </head><body>{children}<Analytics/></body></html>;
}
