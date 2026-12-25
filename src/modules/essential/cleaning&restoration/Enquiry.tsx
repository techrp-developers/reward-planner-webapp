import { useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, Minus, Plus, Pencil } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useLocation } from '../../../context/LocationContext';
import * as api from './api';
import { errorText, historyPath, picture, useCareQuery } from './catalogue';
import Fields, { labelFor, treatment } from './Fields';

type Props = {category:api.CatalogueItem; provider?:api.CatalogueItem; type:api.CatalogueItem; back:string};
const steps=['Treatment','Service','Item','Details','Review'];
const headings=['Choose treatment','Choose service','Item details','Your details','Review enquiry'];
const REVIEW=steps.length-1;
const today=()=>new Date().toLocaleDateString('sv-SE');

export default function Enquiry({category,provider,type,back}:Props){
  const query=useCareQuery(['form',category.id],()=>api.getCategoryForm(category.id));
  const client=useQueryClient();
  const {user}=useAuth();
  const {savedAddresses}=useLocation();
  const [step,setStep]=useState(0);
  const [answers,setAnswers]=useState<Record<string,api.Answer>>({});
  const [item,setItem]=useState('');
  const [quantity,setQuantity]=useState(1);
  const [notes,setNotes]=useState('');
  const [optionId,setOptionId]=useState<string>();
  const [photos,setPhotos]=useState<api.UploadedPhoto[]>([]);
  const [contact,setContact]=useState({
    name:user?.name || [user?.first_name,user?.last_name].filter(Boolean).join(' '),
    phone:String(user?.phone || user?.mobile || '').replace(/\D/g,'').slice(-10),
    city:user?.city || '',pin:String(user?.pincode || ''),addressId:'',address:'',pickup:false,date:'',consent:false
  });
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [result,setResult]=useState<api.EnquiryResult>();
  const lock=useRef(false);
  const heading=useRef<HTMLHeadingElement>(null);
  const fields=query.data?.fields.filter(api.isFormFieldActive) || [];
  const pricing=query.data?.pricing ?? category.pricing ?? null;
  const services=api.serviceOptions(query.data?.pricingOptions.length ? query.data.pricingOptions : category.pricingOptions || []);
  // One option is preselected; the choice lives here, so Back and Edit keep it.
  const chosenKey=optionId ?? (services.length===1 ? api.optionKey(services[0]) : undefined);
  const chosen=services.find(o=>api.optionKey(o)===chosenKey);
  const mustChoose=services.length>1 && pricing?.selectionRequired===true;
  const total=!services.length ? 'Price on enquiry' : chosen ? api.priceText(chosen)! : 'Choose a service option to see the price';
  const totalWas=chosen ? api.standardPrice(chosen) : null;
  // The enquiry contract has no option field (the server prices from its own data and ignores app prices),
  // so the chosen option travels in the item notes for the team instead of being dropped.
  const optionNote=chosen?.serviceName ? 'Service option: '+chosen.serviceName : '';
  const L=api.ENQUIRY_LIMITS;
  const treatments=fields.filter(treatment);
  const other=fields.filter(f=>!treatment(f));
  const image=picture(category);
  const address=savedAddresses.find(a=>String(a.id??a.address_id)===contact.addressId);
  const street=address ? [address.address_line1 || address.address_line_1 || address.address,address.landmark].filter(Boolean).join(', ') : contact.address.trim();
  const update=(patch:Partial<typeof contact>)=>setContact({...contact,...patch});
  const go=(n:number)=>{
    setError('');setStep(n);
    requestAnimationFrame(()=>{heading.current?.focus({preventScroll:true});window.scrollTo(0,0);});
  };
  const chips=(list:api.FormField[])=>list.map(f=>labelFor(f,answers[f.fieldKey])).filter(Boolean).join(' · ');
  const fieldSet=(list:api.FormField[])=><Fields fields={list} answers={answers}
    change={(k,v)=>{setError('');setAnswers(prev=>({...prev,[k]:v}));}}/>;
  const upload=async(file:File)=>{
    if(lock.current)return;
    lock.current=true;setBusy(true);setError('');
    try{
      const photo=await api.uploadEnquiryPhoto(file);
      setPhotos(prev=>[...prev,photo]);
    }catch(e){setError(errorText(e));}
    finally{lock.current=false;setBusy(false);}
  };
  const advance=async()=>{
    if(lock.current||result)return;
    const missing=(step===0?treatments:step===2?other:[]).find(f=>f.isRequired && !String(answers[f.fieldKey]??'').trim());
    if(missing)return setError('Please complete '+missing.label+'.');
    if(step===1&&mustChoose&&!chosen)return setError('Choose a service option to continue.');
    const bad=step===2 ? api.answerProblem(other,answers) : step===0 ? api.answerProblem(treatments,answers) : null;
    if(bad)return setError(bad);
    if(step===2&&!item.trim())return setError('Enter an item name.');
    if(step===3&&(!contact.name.trim()||!contact.city.trim()||(contact.pickup&&!contact.addressId&&!street)))return setError('Please complete all required contact and pickup details.');
    if(step<REVIEW)return go(step+1);
    if(!/^[6-9]\d{9}$/.test(contact.phone))return setError('Please edit your details: enter a 10-digit Indian mobile number.');
    if(!/^\d{6}$/.test(contact.pin.trim()))return setError('Please edit your details: enter a six-digit PIN code.');
    const itemNotes=[notes.trim(),optionNote].filter(Boolean).join('\n');
    if(itemNotes.length>L.notes)return setError(`Item notes can be up to ${L.notes} characters.`);
    if(contact.pickup && contact.date<today())return setError('Please edit your details and choose a valid pickup date.');
    lock.current=true;setBusy(true);setError('');
    try{
      const confirmation=await api.submitEnquiry({
        providerId:provider?.id,serviceTypeId:type.id,customerName:contact.name.trim(),
        customerMobile:contact.phone,cityArea:contact.city.trim(),pincode:contact.pin.trim(),
        // the server accepts only a numeric id of one of the user's own saved addresses
        addressId:/^[1-9]\d*$/.test(contact.addressId) ? contact.addressId : undefined,pickupRequired:contact.pickup,partnerShareConsent:contact.consent,
        customerNotes:[(!address||!/^[1-9]\d*$/.test(contact.addressId))&&street&&'Address: '+street,contact.pickup&&'Preferred pickup date: '+contact.date].filter(Boolean).join('\n')||undefined,
        items:[{categoryId:category.id,itemName:item.trim(),quantity,answers:api.cleanAnswers(fields,answers),
          itemNotes:itemNotes||undefined,...(photos.length?{photos:photos.map(p=>p.reference)}:{})}],
      });
      setResult(confirmation);
      void client.invalidateQueries({queryKey:['care']});
      window.scrollTo(0,0);
    }catch(e){setError(errorText(e));lock.current=false;}
    finally{setBusy(false);}
  };
  if(result)return <section className="cr-box" role="status"><h1>Enquiry submitted</h1>
    <p>{result.enquiryNo} · {result.status}</p><Link className="cr-btn primary" replace to={historyPath+'/'+encodeURIComponent(result.enquiryId)}>View enquiry <ArrowRight/></Link></section>;
  if(query.isPending)return <p role="status">Loading treatments…</p>;
  if(query.isError)return <p role="alert">{errorText(query.error)} <button onClick={()=>query.refetch()}>Retry</button></p>;
  const edit=(n:number)=><button type="button" disabled={busy} onClick={()=>go(n)}><Pencil size={14}/> Edit</button>;
  return <>
    <div className="cr-enquiry-top">
    <h1 ref={heading} tabIndex={-1}>{headings[step]}</h1>
    <ol className="cr-steps" style={{'--n':steps.length} as CSSProperties}>{steps.map((s,i)=><li key={s} aria-current={step===i?'step':undefined} className={i<step?'done':''}>
      <span>{i<step?<Check size={18}/>:i+1}</span>{s}</li>)}</ol>
    </div>
    <div className="cr-columns">
      <form className="cr-box" onSubmit={e=>{e.preventDefault();void advance();}}>
        <fieldset disabled={busy} onChange={()=>setError('')}>
        {step===0 && (treatments.length?fieldSet(treatments):<><h2>{category.name}</h2><p>No separate treatment selection is required for this item.</p></>)}
        {step===1 && <>
          <h2>Services</h2>
          {services.length ? <>
            <p className="cr-hint">Select one. Prices are estimates.</p>
            <div className="cr-services" role="radiogroup" aria-label="Services">{services.map(o=>{
              const key=api.optionKey(o), head=api.shortPrice(o), was=api.standardPrice(o);
              const save=typeof o.directSavings==='number'&&o.directSavings>0 ? api.money(o.directSavings,o.currency) : null;
              const pays=typeof o.applicableCoins==='number'&&o.applicableCoins>0 ? api.money(o.employeePays,o.currency) : null;
              const unit=o.unit && !/\bper\b/i.test(head||'') ? 'per '+o.unit.toLowerCase() : '';
              return <label key={key} className="cr-service">
                <input type="radio" name="cr-service" checked={key===chosenKey} onChange={()=>{setError('');setOptionId(key);}}/>
                <span>
                  <span className="cr-service-head"><b>{o.serviceName}</b>{unit && <small>{unit}</small>}</span>
                  <span className="cr-service-price">{was && <s>{was}</s>}<strong>{head}</strong>{save && <em>Save {save}</em>}</span>
                  {pays && <span className="cr-service-coins">Use {o.applicableCoins} coins → You pay {pays}</span>}
                  {o.remarks && <small>{o.remarks}</small>}
                </span>
              </label>;})}</div>
          </> : <p className="cr-hint">Price on enquiry. Continue and our team will quote after reviewing your enquiry.</p>}
        </>}
        {step===2 && <>
          <label>Item name *<input required maxLength={L.itemName} value={item} placeholder="Describe your item" onChange={e=>setItem(e.target.value)}/></label>
          <div>Quantity *<div className="cr-qty">
            <button type="button" aria-label="Decrease quantity" disabled={quantity<=1} onClick={()=>setQuantity(quantity-1)}><Minus/></button>
            <output>{quantity}</output>
            <button type="button" aria-label="Increase quantity" disabled={quantity>=L.quantity} onClick={()=>setQuantity(Math.min(L.quantity,quantity+1))}><Plus/></button>
          </div></div>
          {fieldSet(other)}
          <label>Notes (optional)<textarea maxLength={L.notes-60} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
          {photos.length<L.photos && <label>Item photos (optional)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{
            const file=e.target.files?.[0];e.target.value='';if(file)void upload(file);
          }}/><small>JPEG, PNG or WebP, up to 5 MB each, at most {L.photos} photos.</small></label>}
          {photos.map((p,i)=><button type="button" key={p.reference} onClick={()=>setPhotos(photos.filter((_,j)=>j!==i))}>Remove photo {i+1}</button>)}
        </>}
        {step===3 && <>
          <div className="cr-fields">
            <label>Name *<input required maxLength={L.name} autoComplete="name" value={contact.name} onChange={e=>update({name:e.target.value})}/></label>
            <label>Mobile number *<input type="tel" required inputMode="numeric" pattern="[6-9][0-9]{9}" title="Enter a 10-digit Indian mobile number" maxLength={10} value={contact.phone} onChange={e=>update({phone:e.target.value})}/></label>
          </div>
          {!!savedAddresses.length && <label>Saved address<select value={contact.addressId} onChange={e=>{
            const a=savedAddresses.find(a=>String(a.id??a.address_id)===e.target.value);
            update({addressId:e.target.value,city:a?.city||'',pin:String(a?.pincode||a?.pin_code||'')});
          }}><option value="">Use another address</option>{savedAddresses.map(a=><option key={a.id??a.address_id} value={a.id??a.address_id}>
            {[a.address_type||a.label,a.address_line1||a.address,a.city,a.pincode].filter(Boolean).join(' · ')}</option>)}</select></label>}
          {!address && <label>Street address {contact.pickup?'*':'(optional)'}<input required={contact.pickup} value={contact.address} onChange={e=>update({address:e.target.value})}/></label>}
          <div className="cr-fields">
            <label>City *<input required maxLength={L.city} value={contact.city} onChange={e=>update({city:e.target.value})}/></label>
            <label>PIN code *<input required inputMode="numeric" maxLength={6} pattern="[1-9][0-9]{5}" title="Enter a six-digit PIN code" value={contact.pin} onChange={e=>update({pin:e.target.value})}/></label>
          </div>
          <label className="cr-toggle"><input type="checkbox" checked={contact.pickup} onChange={e=>update({pickup:e.target.checked})}/>Request pickup</label>
          {contact.pickup && <label>Preferred pickup date *<input type="date" min={today()} required value={contact.date} onChange={e=>update({date:e.target.value})}/></label>}
          <label className="cr-toggle"><input type="checkbox" checked={contact.consent} onChange={e=>update({consent:e.target.checked})}/>Allow partner contact for pickup and service updates</label>
        </>}
        {step===REVIEW && <>
          <div><header><h2>{type.name} · {category.name}</h2>{edit(0)}</header><p>{chips(treatments)}</p></div>
          <div className="cr-review-price"><header><h2>Service</h2>{edit(1)}</header>
            <p>{chosen ? chosen.serviceName : services.length ? 'No service option chosen' : 'No priced service option'}</p>
            <p className="cr-total">Estimated total <b>{total}</b>{totalWas && <s>{totalWas}</s>}</p>
            {chosen?.remarks && <p>{chosen.remarks}</p>}</div>
          <div><header><h2>{item} × {quantity}</h2>{edit(2)}</header><p>{chips(other)}</p><p>{notes}</p>
            {photos.length>0 && <p>{photos.length} photo(s) attached</p>}</div>
          <div><header><h2>Your details</h2>{edit(3)}</header><p>{contact.name} · {contact.phone}</p>
            <p>{[street,contact.city,contact.pin].filter(Boolean).join(', ')}</p>
            <p>{contact.pickup?'Pickup requested for '+contact.date:'No pickup requested'} · Partner contact {contact.consent?'on':'off'}</p></div>
          <p className="cr-note">Our team will contact you with a quotation after reviewing your enquiry.</p>
        </>}
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <footer>{step===0?<Link to={back}>Back</Link>:<button type="button" disabled={busy} onClick={()=>go(step-1)}>Back</button>}
        <button className="cr-btn primary" type="submit" disabled={busy}>{busy?'Please wait…':step===REVIEW?'Submit enquiry':step===REVIEW-1?'Review enquiry':'Continue'} <ArrowRight size={18}/></button></footer>
      </form>
      <aside className="cr-box cr-enquiry-summary"><h2>Enquiry summary</h2>
        <div className="cr-summary" style={{backgroundColor:image.tone}}><div>{category.name}<small>{type.name}</small></div>{image.src&&<img src={image.src} alt=""/>}</div>
        {item && <b>{item} × {quantity}</b>}
        {chips(treatments) && <div>Selected treatments<p>{chips(treatments)}</p></div>}
        {chosen && <div>Service<p>{chosen.serviceName}</p></div>}
        <footer><small>Estimated total</small><span>{total}{totalWas && <s>{totalWas}</s>}</span></footer>
      </aside>
    </div>
  </>;
}
