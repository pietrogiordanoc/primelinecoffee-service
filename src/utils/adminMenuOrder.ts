/** Stored menu order can only reorder known entries, never add or remove a route. */
export function normalizeMenuOrder<T extends {href:string}>(items:readonly T[],stored:unknown):T[] {
 const known=new Map(items.map(item=>[item.href,item]));
 const result:T[]=[];
 if(Array.isArray(stored)) for(const href of stored){
  if(typeof href!=='string')continue;
  const item=known.get(href);if(item){result.push(item);known.delete(href);}
 }
 for(const item of items)if(known.has(item.href)){result.push(item);known.delete(item.href);}
 return result;
}
export function moveMenuItem(order:readonly string[],from:string,to:string):string[]{
 const fromIndex=order.indexOf(from),toIndex=order.indexOf(to);
 if(fromIndex<0||toIndex<0||fromIndex===toIndex)return [...order];
 const next=[...order];next.splice(fromIndex,1);next.splice(toIndex,0,from);return next;
}

/** Keep the stored dashboard key, but distinguish direct dashboard navigation from the landing redirect. */
export function adminMenuDestination(href:string):string {
 return href==='/admin'?'/admin/dashboard':href;
}

/** Form Reference is administrative documentation, not the operational report forms. */
export function visibleAdminMenu<T extends {href:string}>(items:readonly T[],role:string|undefined):T[]{
 return items.filter(item=>item.href!=='/admin/forms'||role==='super_admin');
}
