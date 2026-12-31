import { useState } from 'react';
import { Check, WandSparkles } from 'lucide-react';
import { type Theme, type Preference, themes } from './themes';

export function useThemePreference(id:string) {
  const [choices,setChoices] = useState<Record<string,Preference>>({});
  const key='omnibi.theme.'+id;
  function read():Preference {
    try {
      const value=localStorage.getItem(key);
      if (value && Object.prototype.hasOwnProperty.call(themes,value)) return value as Theme;
    } catch { /* Storage may be unavailable in private windows. */ }
    return 'auto';
  }
  function choose(value:Preference) {
    setChoices(prev=>({...prev,[key]:value}));
    try {
      if (value==='auto') localStorage.removeItem(key);
      else localStorage.setItem(key,value);
    } catch { /* Keep the selection for this session. */ }
  }
  return [choices[key] ?? read(),choose] as const;
}

export function ThemePicker({detected,preference,choose}:{
  detected:Theme; preference:Preference; choose:(value:Preference)=>void;
}) {
  return <>
    <p className="muted">Automatic follows the dataset’s original columns and name. Your choice applies only to this dataset in this browser.</p>
    <div className="theme-list">
      <button aria-pressed={preference==='auto'} onClick={()=>choose('auto')}>
        <WandSparkles/> Automatic · {themes[detected].name}{preference==='auto' && <Check/>}
      </button>
      {(Object.keys(themes) as Theme[]).map(key=>{
        const {icon:Icon,base,name,primary,secondary} = themes[key];
        return <button key={key} aria-pressed={preference===key} onClick={()=>choose(key)}>
          <span style={{background:`linear-gradient(135deg,${base} 68%,${secondary} 69%)`,color:primary}}><Icon/></span>
          {name}{preference===key && <Check/>}
        </button>;
      })}
    </div>
  </>;
}
