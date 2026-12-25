import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ChevronRight, Plus } from 'lucide-react';
import { getApiSession, getImageUrl } from '../../../api/client';
import { getCustomerEnquiries, getCustomerEnquiry, type CustomerEnquiry } from './api';
import { art, errorText, historyPath, root, useCareQuery } from './catalogue';

const closed=(state:string)=>/^(closed|completed|cancelled|canceled|rejected|declined|expired)$/i.test(state);
const date=(s:string)=>s&&Number.isFinite(Date.parse(s))?new Date(s).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}):'';
function Badge({entry}:{entry:CustomerEnquiry}){
  return <span className={'cr-badge'+(closed(entry.status)?' closed':'')}>{entry.statusLabel||entry.status.replace(/_/g,' ')}</span>;
}

function Details({id}:{id:string}){
  const query=useCareQuery(['detail',id],()=>getCustomerEnquiry(id));
  if(query.isPending)return <p>Loading enquiry…</p>;
  if(query.isError)return <p role="alert">{errorText(query.error)} <button onClick={()=>query.refetch()}>Retry</button></p>;
  const data=query.data;
  const activity=data.activity?.length?data.activity:data.history||[];
  return <>
    <header><h1>{data.enquiryNo}</h1><Badge entry={data}/></header>
    <div className="cr-columns">
      <section className="cr-box">
        <h2>Service details</h2>
        <p>{[data.serviceTypeName,data.providerName,date(data.createdAt)].filter(Boolean).join(' · ')}</p>
        {data.items?.map(item=><div key={item.id}>
          <div className="cr-summary"><div>{item.itemName} × {item.quantity}<small>{item.categoryName}</small></div>
          {art(item.categoryName)&&<img src={art(item.categoryName).src} alt=""/>}</div>
          {Object.entries(item.answers||{}).map(([k,a])=><p key={k}><b>{a.label||k}</b> — {a.valueLabels?.join(', ')||String(a.value)}</p>)}
          {item.notes&&<p>{item.notes}</p>}
          <div className="cr-photos">{item.photos?.map(p=><img key={p.url} src={getImageUrl(p.url)} loading="lazy" alt={item.itemName}/>)}</div>
        </div>)}
      </section>
      <aside className="cr-box"><h2>Enquiry progress</h2>
        {!activity.length && <Badge entry={data}/>}
        {activity.map((event,i)=><div key={event.id??i}><b>{event.title||event.status}</b><p>{event.description}</p><small>{date(event.createdAt)}</small></div>)}
        <h2>Contact &amp; pickup</h2><div>{data.customerName}<p>{data.customerMobile}</p>
        <p>{String(data.addressSnapshot?.address_line1||data.addressSnapshot?.address||'')}</p>
        <p>{data.cityArea} · {data.pincode}</p><p>{data.pickupRequired?'Pickup requested':'No pickup requested'}</p>
        <p className="whitespace-pre-line">{data.customerNotes}</p></div>
      </aside>
    </div>
  </>;
}

export default function History(){
  const {id}=useParams();
  const [filter,setFilter]=useState('All enquiries');
  const [search,setSearch]=useState('');
  const query=useInfiniteQuery({
    queryKey:['care',getApiSession(),'history'],initialPageParam:1,enabled:!id,
    queryFn:({pageParam})=>getCustomerEnquiries(pageParam),retry:false,
    getNextPageParam:(last)=>last.hasMore?last.page+1:undefined,
  });
  const entries=query.data?.pages.flatMap(page=>page.items).filter(e=>
    (filter==='All enquiries'||closed(e.status)===(filter==='Closed')) &&
    [e.enquiryNo,e.serviceTypeName,...(e.items||[]).map(i=>i.itemName)].join(' ').toLowerCase().includes(search.trim().toLowerCase()))||[];
  return <>
    <header>{id?<Link to={historyPath}>← My enquiries</Link>:<h1>My enquiries</h1>}
      <Link className="cr-btn primary" to={root}><Plus size={18}/> New enquiry</Link></header>
    {id?<Details id={id}/>:<section className="cr-box">
      <header><div className="cr-tabs">{['All enquiries','Active','Closed'].map(f=>
        <button key={f} aria-pressed={filter===f} onClick={()=>setFilter(f)}>{f}</button>)}</div>
        <input type="search" aria-label="Search enquiries" placeholder="Search by reference or item" value={search} onChange={e=>setSearch(e.target.value)}/></header>
      {query.isPending?<p>Loading enquiries…</p>:!query.isError&&!entries.length&&<p>No matching enquiries{query.hasNextPage?' on loaded pages':''}.</p>}
      {entries.map(e=>{
        const first=e.items?.[0];
        const image=art(first?.categoryName);
        return <Link className="cr-row" key={e.id} to={historyPath+'/'+encodeURIComponent(e.id)}>
          <div>{image&&<img src={image.src} loading="lazy" alt=""/>}<div>{first?.itemName||first?.categoryName||e.enquiryNo}<small>{e.serviceTypeName}</small></div></div>
          <span>{e.enquiryNo}</span><time>{date(e.createdAt)}</time><Badge entry={e}/><b>View details <ChevronRight size={16}/></b>
        </Link>;
      })}
      {query.isError?<p role="alert">{errorText(query.error)} <button onClick={()=>query.isFetchNextPageError?query.fetchNextPage():query.refetch()}>Retry</button></p>:
        query.hasNextPage&&<button className="cr-btn" disabled={query.isFetchingNextPage} onClick={()=>query.fetchNextPage()}>Load more</button>}
    </section>}
  </>;
}
