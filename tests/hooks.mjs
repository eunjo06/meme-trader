import {registerHooks} from 'node:module';
// Resolve the app's '@/...' and extensionless TS imports so tests run the real modules.
const root=new URL('../',import.meta.url);
registerHooks({resolve(specifier,context,next){
 if(specifier.startsWith('@/'))return next(new URL(specifier.slice(2)+'.ts',root).href,context);
 const parent=context.parentURL??'';
 if((specifier.startsWith('./')||specifier.startsWith('../'))&&parent.startsWith(root.href)&&!parent.includes('/node_modules/')&&!/\.[a-z]+$/.test(specifier))return next(specifier+'.ts',context);
 return next(specifier,context);
}});
