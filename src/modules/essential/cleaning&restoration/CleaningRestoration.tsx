import type { CSSProperties } from 'react';
import { Link, Route, Routes, useSearchParams } from 'react-router-dom';
import { ArrowRight, ClipboardList, House, MessageCircle, MousePointerClick, Scissors, Send, Sparkles, WashingMachine } from 'lucide-react';
import { art, errorText, fit, historyPath, picture, root, useCatalogue } from './catalogue';
import { getCleaningRestorationError, isAcceptingEnquiries, priceText, shortPrice } from './api';
import Enquiry from './Enquiry';
import History from './History';
import './care.css';
import './care-home.css';
import './care-enquiry.css';
import './care-history.css';

function Catalogue({create=false}: {create?:boolean}) {
  const [params,setParams] = useSearchParams();
  const { provider,available,tabs,service,type,items,category,accepting,loading,offline,failed,retry } = useCatalogue(params);
  const restore = service === 'Restoration';
  const selection = { ...(provider && {provider:String(provider.id)}), ...(type && {type:String(type.id)}) };
  const back = root + '?' + new URLSearchParams(selection);
  const status = getCleaningRestorationError(failed?.error).status;
  const failure = offline ? 'You’re offline. Reconnect to load the catalogue.'
    : status === 401 ? 'Sign in again to load the catalogue.'
    : status === 403 ? 'Your account does not have access to this catalogue.'
    : failed ? errorText(failed.error) : '';
  const notice = <div className="cr-box cr-notice" role={failure ? 'alert' : 'status'}>
    {loading ? 'Loading services…' : failure || (type
      ? 'No categories are currently available for this service.'
      : 'No ' + service.toLowerCase() + ' services are currently available.')}
    {!loading && <button type="button" className="cr-btn" onClick={retry}>Retry</button>}
  </div>;
  if (create) {
    if (failure) return <div className="cr-enquiry">{notice}</div>;
    if (loading) return <div className="cr-enquiry"><p role="status">Loading enquiry…</p></div>;
    if (!category || !accepting || !isAcceptingEnquiries(category) || params.get('type')!==String(type.id) ||
        (params.has('provider') && params.get('provider')!==String(provider?.id))) {
      return <div className="cr-enquiry"><p>This service is unavailable. <Link to={root}>Choose another service</Link></p></div>;
    }
    return <div className="cr-enquiry"><Enquiry key={back+category.id} {...{category,provider,type,back}}/></div>;
  }
  const cleaningArt=art('cleaning')?.src;
  return <div className="cr-home">
    <nav className="cr-essentials" aria-label="Essentials">
      <span className="cr-essential" aria-current="page">
        <i aria-hidden="true">{cleaningArt ? <img src={cleaningArt} alt=""/> : <Sparkles/>}</i>Cleaning &amp; Restoration
      </span>
      {([['Laundry',WashingMachine],['Salon',Scissors],['House Cleaning',House]] as const).map(([label,Icon])=>
        <span key={label} className="cr-essential is-soon" aria-disabled="true">
          <i aria-hidden="true"><Icon/></i>{label}<em>Coming soon</em>
        </span>)}
    </nav>
    <header><h1>Cleaning &amp; Restoration</h1><Link className="cr-btn" to={historyPath}><ClipboardList size={18}/> My enquiries</Link></header>
    <div className="cr-hero">
      <div>
        <h2>{restore ? <>Restore your<br/>leather favourites.</> : <>Fresh again.<br/>Loved for longer.</>}</h2>
        <p>{restore ? 'Expert care for your most valued belongings.' : 'Professional care for your everyday essentials.'}</p>
        <strong>Care by {provider?.name || 'United Shine'}</strong>
      </div>
      <div className="cr-art" aria-hidden="true">
        <img src={art(restore?'leather-jacket':'leather-bag').src} alt="" style={fit(art(restore?'leather-jacket':'leather-bag').bounds)}/>
        <img src={art(restore?'leather-bag':'sports-shoes').src} alt="" style={fit(art(restore?'leather-bag':'sports-shoes').bounds)}/>
      </div>
    </div>
    {available.length>1 && <label>Care provider<select value={provider.id} onChange={e=>setParams({provider:e.target.value,service})}>
      {available.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
    <header className="cr-switch"><h2>Choose a service</h2><div className="cr-tabs" role="group" aria-label="Choose a service"
      style={{'--n':tabs.length,'--i':Math.max(0,tabs.indexOf(service))} as CSSProperties}>
      {tabs.map(name => <button type="button" key={name} aria-pressed={service === name}
        onClick={() => setParams({ ...(provider && {provider:String(provider.id)}), service:name }, {replace:true})}>
        {art(name) && <img src={art(name).src} alt=""/>}{name}
      </button>)}
    </div></header>
    <h2>{restore?'What needs restoring?':'What needs cleaning?'}</h2>
    {loading || failure || !items.length ? notice :
    <div className="cr-grid">{items.map(item=>{
      const image=picture(item);
      const open=accepting && isAcceptingEnquiries(item);
      const price=shortPrice(item.pricing);
      const content=<><b>{item.name}</b><span className="cr-price" title={priceText(item.pricing) || undefined}>{price || 'Price on enquiry'}</span>{open?<span className="cr-go"><ArrowRight/></span>:<small>Unavailable</small>}
        {image.src ? <img src={image.src} loading="lazy" alt="" style={fit(image.bounds)}/>
          : <span className="cr-fallback" aria-hidden="true"><Sparkles/></span>}</>;
      return open ? <Link key={item.id} to={root+'/enquiry?'+new URLSearchParams({...selection,category:String(item.id)})}>{content}</Link>
        : <div key={item.id}>{content}</div>;
    })}</div>}
    <section className="cr-box"><h2>How it works</h2><div className="cr-how">
      <div><MousePointerClick/><b>Choose service</b><p>Select your item and treatment.</p></div>
      <div><Send/><b>Submit enquiry</b><p>Provide item and contact details.</p></div>
      <div><MessageCircle/><b>Receive quote</b><p>Our team contacts you with pricing.</p></div>
    </div></section>
  </div>;
}

export default function CleaningRestoration(){
  return <div className="cr"><div className="cr-wrap">
    <nav aria-label="Breadcrumb"><Link to="/"><Sparkles size={15}/> Essentials</Link> / <Link to={root}>Cleaning &amp; Restoration</Link></nav>
    <Routes>
      <Route index element={<Catalogue/>}/>
      <Route path="enquiry" element={<Catalogue create/>}/>
      <Route path="my-enquiries/:id?" element={<History/>}/>
      <Route path="*" element={<Link to={root}>Return to Cleaning &amp; Restoration</Link>}/>
    </Routes>
  </div></div>;
}
