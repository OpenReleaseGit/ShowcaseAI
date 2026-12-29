// The choice to run an app in a virtual machine, and the way to switch that on in Windows when it is off.
import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { call, go, set, toast, useStore } from '../lib/api.js';
import { Btn, Notice, Switch } from './kit.jsx';

const WHY = {
  home: 'Needs Windows Pro, Enterprise or Education. This computer has Windows Home.', none: 'Needs Windows 10 or 11 Pro, Enterprise or Education.',
  off: 'Uses Windows Sandbox, a part of Windows that is switched off on this computer.', restart: 'Switched on. Restart Windows once to finish.',
};
export function VmSwitch({ on, onChange }) {
  const state = useStore((s) => s.vm?.state) || 'none', [busy, setBusy] = useState(false), ready = state === 'ready';
  const turnOn = async () => { setBusy(true); const vm = await go(() => call('/api/vm/on', 'POST', {})); setBusy(false); if (vm) { set({ vm }); toast(vm.state === 'ready' ? 'The virtual machine is ready' : 'Restart Windows once to finish'); } };
  return <div className="vm"><Switch on={on} disabled={!ready && !on} onChange={onChange} note={WHY[state] || 'For apps you do not fully trust. It gets a clean Windows of its own that is thrown away afterwards. Starting takes longer, and its window waits behind yours.'}>Run it in a virtual machine</Switch>
    {state === 'off' && <Btn size="sm" busy={busy} onClick={turnOn}><ShieldCheck size={13} />Switch it on in Windows</Btn>}{on && !ready && <Notice kind="warn">The app will not start until this is ready. Switch it off to use the hidden desktop.</Notice>}</div>;
}
