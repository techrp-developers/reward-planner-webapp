import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ArrowLeft, ChevronRight, MapPin, NotebookPen, Phone, Plus, Truck, UserRound } from 'lucide-react';
import { getApiSession, getImageUrl } from '../../../api/client';
import { getCustomerEnquiries, getCustomerEnquiry, type CustomerEnquiry } from './api';
import { art, errorText, historyPath, root, useCareQuery } from './catalogue';

const closed=(state:string)=>/^(closed|completed|cancelled|canceled|rejected|declined|expired)$/i.test(state);
const date=(s:string)=>s&&Number.isFinite(Date.parse(s))?new Date(s).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}):'';
function Badge({entry}:{entry:CustomerEnquiry}){
  return <span className={'cr-badge'+(closed(entry.status)?' closed':'')} data-status={entry.status}>{entry.statusLabel||entry.status.replace(/_/g,' ')}</span>;
}
/** Display only: the enquiry form appends "Service option: …" as its own line of the item notes. */
const OPTION_PREFIX='Service option: ';

function Details({id,actions}:{id:string;actions:ReactNode}){
  const query=useCareQuery(['detail',id],()=>getCustomerEnquiry(id));
  if(query.isPending)return <><div className="cr-hist-top">{actions}</div><p className="cr-hist-state" role="status">Loading enquiry…</p></>;
  if(query.isError)return <><div className="cr-hist-top">{actions}</div><p className="cr-hist-state" role="alert">{errorText(query.error)} <button onClick={()=>query.refetch()}>Retry</button></p></>;
  const data=query.data;
  const activity=data.activity?.length?data.activity:data.history||[];
  const address=String(data.addressSnapshot?.address_line1||data.addressSnapshot?.address||'');
  return <>
    <div className="cr-hist-top">{actions}<header className="cr-hist-title"><h1>{data.enquiryNo}</h1><Badge entry={data}/></header></div>
    <div className="cr-columns cr-hist-columns">
      <section className="cr-box cr-hist-service">
        <h2>Service details</h2>
        <p className="cr-hist-meta">{[data.serviceTypeName,data.providerName,date(data.createdAt)].filter(Boolean).join(' · ')}</p>
        {data.items?.map(item=><div key={item.id} className="cr-hist-item">
          <div className="cr-summary"><div>{item.itemName} × {item.quantity}<small>{item.categoryName}</small></div>
          {art(item.categoryName)&&<img src={art(item.categoryName).src} alt=""/>}</div>
          <dl className="cr-hist-facts">
            {Object.entries(item.answers||{}).map(([k,a])=><div key={k}><dt>{a.label||k}</dt><dd>{a.valueLabels?.join(', ')||String(a.value)}</dd></div>)}
            {item.notes?.split('\n').filter(line=>line.trim()).map((line,i)=>line.startsWith(OPTION_PREFIX)
              ?<div key={'n'+i}><dt>{OPTION_PREFIX.slice(0,-2)}</dt><dd>{line.slice(OPTION_PREFIX.length)}</dd></div>
              :<div key={'n'+i} className="cr-hist-note"><dd>{line}</dd></div>)}
          </dl>
          {!!item.photos?.length&&<div className="cr-photos">{item.photos.map(p=><img key={p.url} src={getImageUrl(p.url)} loading="lazy" alt={item.itemName}/>)}</div>}
        </div>)}
      </section>
      <aside className="cr-hist-side">
        <section className="cr-box cr-hist-progress"><h2>Enquiry progress</h2>
          {!activity.length && <div className="cr-hist-current"><Badge entry={data}/></div>}
          {!!activity.length&&<ol className="cr-hist-events">
            {activity.map((event,i)=><li key={event.id??i}><b>{event.title||event.status}</b>{event.description&&<p>{event.description}</p>}{date(event.createdAt||'')&&<small>{date(event.createdAt||'')}</small>}</li>)}
          </ol>}
        </section>
        <section className="cr-box cr-hist-contact"><h2>Contact &amp; pickup</h2>
          <ul>
            <li><UserRound aria-hidden="true"/><b>{data.customerName}</b></li>
            {data.customerMobile&&<li><Phone aria-hidden="true"/><span>{data.customerMobile}</span></li>}
            {address&&<li><MapPin aria-hidden="true"/><span>{address}</span></li>}
            <li><MapPin aria-hidden="true" className={address?'cr-hist-ghost':undefined}/><span>{data.cityArea} · {data.pincode}</span></li>
            <li><Truck aria-hidden="true"/><span>{data.pickupRequired?'Pickup requested':'No pickup requested'}</span></li>
            {data.customerNotes&&<li><NotebookPen aria-hidden="true"/><span className="whitespace-pre-line">{data.customerNotes}</span></li>}
          </ul>
        </section>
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
  const newEnquiry=<Link className="cr-btn primary" to={root}><Plus size={18}/> New enquiry</Link>;
  if(id)return <div className="cr-history"><Details id={id} actions={<header className="cr-hist-actions">
    <Link className="cr-hist-back" to={historyPath}><ArrowLeft size={17} aria-hidden="true"/> My enquiries</Link>{newEnquiry}</header>}/></div>;
  return <div className="cr-history">
    <header className="cr-hist-top cr-hist-head"><h1>My enquiries</h1>{newEnquiry}</header>
    <section className="cr-hist-list">
      <header className="cr-hist-toolbar"><div className="cr-tabs">{['All enquiries','Active','Closed'].map(f=>
        <button key={f} aria-pressed={filter===f} onClick={()=>setFilter(f)}>{f}</button>)}</div>
        <input type="search" aria-label="Search enquiries" placeholder="Search by reference or item" value={search} onChange={e=>setSearch(e.target.value)}/></header>
      {query.isPending?<p className="cr-hist-state" role="status">Loading enquiries…</p>:!query.isError&&!entries.length&&<p className="cr-hist-state">No matching enquiries{query.hasNextPage?' on loaded pages':''}.</p>}
      {entries.map(e=>{
        const first=e.items?.[0];
        const image=art(first?.categoryName);
        return <Link className="cr-row" key={e.id} to={historyPath+'/'+encodeURIComponent(e.id)}>
          <div className="cr-row-item">{image&&<i className="cr-row-tile"><img src={image.src} loading="lazy" alt=""/></i>}
            <div><strong>{first?.itemName||first?.categoryName||e.enquiryNo}</strong><span className="cr-row-ref">{e.enquiryNo}</span>{e.serviceTypeName&&<small>{e.serviceTypeName}</small>}</div></div>
          <time>{date(e.createdAt)}</time><Badge entry={e}/><b className="cr-row-go">View details <ChevronRight size={16}/></b>
        </Link>;
      })}
      {query.isError?<p className="cr-hist-state" role="alert">{errorText(query.error)} <button onClick={()=>query.isFetchNextPageError?query.fetchNextPage():query.refetch()}>Retry</button></p>:
        query.hasNextPage&&<button className="cr-btn cr-hist-more" disabled={query.isFetchingNextPage} onClick={()=>query.fetchNextPage()}>Load more</button>}
    </section>
  </div>;
}
