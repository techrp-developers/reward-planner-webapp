import { Check } from 'lucide-react';
import type { Answer, FormField } from './api';
import { art } from './catalogue';

export const treatment = (field: FormField) =>
  /treatment|service.?option|service.?type|service.?required|services.?needed|what.*need/i.test(
    [field.fieldGroup,field.fieldKey,field.label].join(' ')) ||
  !!field.options?.some(o=>art(o.label,o.code)?.name.match(/deep-cleaning|stain-removal|odour-removal/));

export function labelFor(field:FormField, answer:Answer){
  return (Array.isArray(answer)?answer:[answer]).map(v=>field.options?.find(o=>o.code===v)?.label ??
    (typeof v==='boolean' ? (v?'Yes':'No') : v)).join(', ');
}
const descriptions:Record<string,string>={
  'deep-cleaning':'Clean the inside and outside.',
  'stain-removal':'Treat spots and marks.',
  'odour-removal':'Reduce unwanted smells.',
};

export default function Fields({fields,answers,change}:{
  fields:FormField[]; answers:Record<string,Answer>; change:(key:string,value:Answer)=>void;
}){
  return fields.map(f=>{
    const {fieldKey:id,inputType:kind,options,isRequired}=f;
    const value=answers[id];
    const update=(v:Answer)=>change(id,v);
    const multiple=kind==='MULTI_SELECT'||kind==='CHECKBOX';
    const boolean=kind==='BOOLEAN'||(kind==='CHECKBOX'&&!options?.length);
    const choices=boolean?[{code:'true',label:'Yes'},{code:'false',label:'No'}]:options;
    const title=<>{f.label}{isRequired?' *':''}</>;
    if(kind==='TEXT'||kind==='NUMBER')return <label key={id}>{title}
      <input type={kind==='NUMBER'?'number':'text'} step="any" value={String(value??'')} required={isRequired}
        onChange={e=>update(kind==='NUMBER'&&e.target.value!==''?Number(e.target.value):e.target.value)}/>
      {f.helpText && <small>{f.helpText}</small>}</label>;
    return <fieldset key={id}><legend>{title}</legend>
      {f.helpText ? <p>{f.helpText}</p> : multiple&&!boolean && <p>Select all that apply.</p>}
      <div className={treatment(f)?'cr-options':'cr-fields'}>
        {choices?.map(o=>{
          const image=art(o.code,o.label);
          const selected=Array.isArray(value)?value.includes(o.code):String(value)===o.code;
          return <button key={o.code} type="button" className="cr-choice" aria-pressed={selected} onClick={()=>{
            if(boolean)return update(o.code==='true');
            if(!multiple)return update(selected&&!isRequired?'':o.code);
            const list=Array.isArray(value)?value:[];
            update(selected?list.filter(v=>v!==o.code):[...list,o.code]);
          }}>
            {image && <img src={image.src} alt=""/>}
            <span>{o.label}{image && <small>{descriptions[image.name]}</small>}</span>
            <i>{selected && <Check size={16}/>}</i>
          </button>;
        })}
        {!choices?.length && <p>No options available.</p>}
      </div>
    </fieldset>;
  });
}
