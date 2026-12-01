"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
type Service = {
  id: string;
  name: string;
  description: string;
  price: number;
  duration: number;
  active: boolean;
};
type Staff = {
  id: string;
  name: string;
  specialty: string;
  start_min: number;
  end_min: number;
  days: number[];
  active: boolean;
};
type Customer = { id: string; name: string; email: string };
type Appointment = {
  id: string;
  service_id: string;
  customer_id: string;
  staff_id: string;
  starts_at: string;
  ends_at: string;
  status: string;
  price: number;
  service_name: string;
  staff_name: string;
  customer_name: string;
};
type Data = {
  user: { name: string; role: string };
  workspace: {
    name: string;
    timezone: string;
    open_min: number;
    close_min: number;
  };
  services: Service[];
  staff: Staff[];
  customers: Customer[];
  appointments: Appointment[];
};
const money = (n: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(n);
const time = (n: number) =>
  `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
const minute = (s: string) => {
  const [h, m] = s.split(":").map(Number);
  return h * 60 + m;
};
async function api(path: string, method = "GET", body?: unknown) {
  const r = await fetch("/api/" + path, {
    method,
    headers:
      method === "GET" ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const d = await r.json();
  if (!r.ok)
    throw Object.assign(Error(d.error || "Request failed."), {
      status: r.status,
    });
  return d;
}
// Use calendar dates in the business timezone, not the viewer's timezone.
const dayKey = (value: string | Date, zone: string) => {
  const parts = new Intl.DateTimeFormat("en-CA", {timeZone: zone, year:"numeric", month:"2-digit", day:"2-digit"}).formatToParts(new Date(value));
  return ["year","month","day"].map(k => parts.find(p => p.type === k)?.value).join("-");
};
const shiftDay = (day: string, n: number) => {
  const d = new Date(day + "T12:00:00Z"); d.setUTCDate(d.getUTCDate()+n); return d.toISOString().slice(0,10);
};
const dayLabel = (day: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", {...options,timeZone:"UTC"}).format(new Date(day+"T12:00:00Z"));
const clock = (value: string, zone: string) => new Intl.DateTimeFormat("en-GB", {timeZone:zone, hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(value));
function WeekCalendar({data, appointments, onSelect}: {data: Data; appointments: Appointment[]; onSelect: (a: Appointment)=>void}) {
  const zone=data.workspace.timezone;
  const [calendarNow,setCalendarNow]=useState(()=>new Date());
  useEffect(()=>{const timer=setInterval(()=>setCalendarNow(new Date()),30000);return ()=>clearInterval(timer);},[]);
  const today=dayKey(calendarNow,zone);
  const [anchor,setAnchor]=useState(today);
  const [person,setPerson]=useState("all");
  const [view,setView]=useState<"day"|"week">("day");
  const [showCancelled,setShowCancelled]=useState(false);
  const monday=shiftDay(anchor,-((new Date(anchor+"T12:00:00Z").getUTCDay()+6)%7));
  const days=Array.from({length:7},(_,i)=>shiftDay(monday,i));
  const visible=appointments.filter(a=>(showCancelled||a.status!=="cancelled")&&(person==="all"||a.staff_id===person)&&(view==="week"?days.includes(dayKey(a.starts_at,zone)):dayKey(a.starts_at,zone)===anchor));
  const stylists=data.staff.filter(st=>(person==="all"||st.id===person)&&(st.active||visible.some(a=>a.staff_id===st.id)));
  const firstHour=Math.max(0,Math.floor(Math.min(data.workspace.open_min,...visible.map(a=>minute(clock(a.starts_at,zone))))/60));
  const lastHour=Math.min(24,Math.ceil(Math.max(data.workspace.close_min,...visible.map(a=>minute(clock(a.ends_at,zone))+(dayKey(a.ends_at,zone)!==dayKey(a.starts_at,zone)?1440:0)))/60));
  const hours=Math.max(1,lastHour-firstHour);
  const currentOffset=(minute(clock(calendarNow.toISOString(),zone))-firstHour*60)/60*80;
  const selectedWeekday=new Date(anchor+"T12:00:00Z").getUTCDay();
  const laneHeight=hours*80;
  const offset=(n:number)=>Math.max(0,Math.min(laneHeight,(n-firstHour*60)/60*80));
  const timelineStyle={gridTemplateColumns:`54px repeat(${Math.max(1,stylists.length)},minmax(145px,1fr))`};
  return <section className="week-panel panel" aria-label="Weekly appointment calendar">
    <div className="week-controls"><div><span className="eyebrow">STUDIO SCHEDULE</span><h2>{view==="day"?dayLabel(anchor,{weekday:"long",day:"numeric",month:"short",year:"numeric"}):`${dayLabel(days[0],{day:"numeric",month:"short"})} – ${dayLabel(days[6],{day:"numeric",month:"short",year:"numeric"})}`}</h2></div><div className="week-buttons"><button aria-pressed={view==="day"} onClick={()=>setView("day")}>Day</button><button aria-pressed={view==="week"} onClick={()=>setView("week")}>Week</button><button onClick={()=>setAnchor(shiftDay(anchor,view==="day"?-1:-7))} aria-label="Previous period">‹</button><button onClick={()=>setAnchor(today)}>Today</button><button onClick={()=>setAnchor(shiftDay(anchor,view==="day"?1:7))} aria-label="Next period">›</button><input type="date" aria-label="Calendar date" value={anchor} onChange={e=>{if(e.target.value)setAnchor(e.target.value)}}/><select aria-label="Filter stylist" value={person} onChange={e=>setPerson(e.target.value)}><option value="all">All stylists</option>{data.staff.map(st=><option key={st.id} value={st.id}>{st.name}</option>)}</select>{view==="week"&&<label className="calendar-toggle"><input type="checkbox" checked={showCancelled} onChange={e=>setShowCancelled(e.target.checked)}/>Cancelled</label>}</div></div>
    {view==="day"?<div className="week-scroll"><div className="timeline-grid" style={timelineStyle}><div className="timeline-heading">Time</div>{stylists.map(st=><div className="timeline-heading" key={st.id}><strong>{st.name}</strong><small>Stylist</small></div>)}<div className="timeline-hours" style={{height:hours*80}}>{Array.from({length:hours},(_,i)=><span key={i} style={{top:i*80}}>{time((firstHour+i)*60)}</span>)}</div>{stylists.map(st=><div className="timeline-lane" key={st.id} style={{height:hours*80}}>{(()=>{const from=Math.max(data.workspace.open_min,st.start_min),to=Math.min(data.workspace.close_min,st.end_min);const off=!st.active||!st.days.includes(selectedWeekday)||from>=to;return off?<div className="off-shift" style={{top:0,height:laneHeight}}/>:<><div className="off-shift" style={{top:0,height:offset(from)}}/><div className="off-shift" style={{top:offset(to),height:laneHeight-offset(to)}}/></>})()}{anchor===today&&currentOffset>=0&&currentOffset<laneHeight&&<div className="now-line" style={{top:currentOffset}} aria-label="Current time"/>}{visible.filter(a=>a.staff_id===st.id&&a.status!=="cancelled").map(a=>{const top=(minute(clock(a.starts_at,zone))-firstHour*60)/60*80;const duration=(Date.parse(a.ends_at)-Date.parse(a.starts_at))/3600000*80;return <button className={"timeline-event "+a.status} key={a.id} style={{top:Math.max(0,top),height:Math.max(18,duration)}} onClick={()=>onSelect(a)} title={`${a.customer_name} · ${a.service_name} · ${clock(a.starts_at,zone)} – ${clock(a.ends_at,zone)}`}><strong>{a.customer_name}</strong><small>{a.service_name} · {clock(a.starts_at,zone)}</small></button>})}</div>)}</div>{!stylists.length&&<p>No stylists available.</p>}</div>:<div className="week-scroll"><div className="week-grid">{days.map(day=>{const entries=visible.filter(a=>dayKey(a.starts_at,zone)===day).sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at));return <div className={"week-day "+(day===today?"today":"")} key={day}><div className="week-day-title"><span>{dayLabel(day,{weekday:"short"})}</span><strong>{dayLabel(day,{day:"numeric"})}</strong><small>{entries.length} bookings</small></div><div className="week-events">{entries.length?entries.map(a=><button className={"week-event "+a.status} key={a.id} onClick={()=>onSelect(a)}><small>{clock(a.starts_at,zone)} – {clock(a.ends_at,zone)}</small><strong>{a.service_name}</strong><span>{a.customer_name}</span><small>{a.staff_name} · {a.status}</small></button>):<p className="week-empty">No appointments</p>}</div></div>})}</div></div>}
    <div className="calendar-legend"><span><i className="legend-confirmed"/>Confirmed</span><span><i className="legend-completed"/>Completed</span><span><i className="legend-absent"/>No-show</span>{view==="day"?<><span><i className="legend-off"/>Outside working hours</span><span><i className="legend-now"/>Current time</span></>:showCancelled?<span><i className="legend-absent"/>Cancelled</span>:null}</div><p className="week-foot">{visible.filter(a=>view==="week"||a.status!=="cancelled").length} appointments · Times shown in {zone}. Select an appointment to view its details. Cancelled bookings are excluded from day view.</p>
  </section>;
}
export function Reserva() {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState("Book");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [service, setService] = useState("");
  const [staff, setStaff] = useState("");
  const [date, setDate] = useState("");
  const [slots, setSlots] = useState<{ start: string; label: string }[]>([]);
  const [start, setStart] = useState("");
  const [customer, setCustomer] = useState("");
  const [reschedule, setReschedule] = useState("");
  const [edit, setEdit] = useState<{
    kind: string;
    record: Record<string, unknown>;
  } | null>(null);
  const [showLogin, setShowLogin] = useState(false);
  const [step,setStep]=useState(1);
  const [slotLoading,setSlotLoading]=useState(false);
  const [selectedAppointment,setSelectedAppointment]=useState("");
  const [now,setNow]=useState(()=>Date.now());
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),15000);return ()=>clearInterval(timer);},[]);
  function navigate(t:string) {setTab(t);setEdit(null);setError("");setNotice("");setShowLogin(false);setQuery("");setStatus("all");setSelectedAppointment("");setReschedule("");setStart("");setStep(1);if(t==="Book"){setService("");setStaff("");setSlots([]);}}

  const reload = useCallback(async () => {
    try {
      const d = (await api("state")) as Data;
      setData(d);
      setTab(t => d.user.role === "customer" && !["Book","My appointments"].includes(t) ? "Book" : d.user.role !== "customer" && t === "My appointments" ? "Overview" : t);
      setService((s) => d.services.some(x=>x.id===s&&x.active)?s:"");
      setStaff((s) => d.staff.some(x=>x.id===s&&x.active)?s:"");
      setCustomer((c) => d.customers.some(x=>x.id===c)?c:d.customers[0]?.id || "");
      setDate(v => v || shiftDay(dayKey(new Date(),d.workspace.timezone),1));
    } catch (e) {
      if ((e as { status: number }).status === 401) {setData(null);setTab("Book");setStep(1);setReschedule("");}
      else setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => void reload(), 0);
    return () => clearTimeout(timer);
  }, [reload]);
  useEffect(() => {
    if (!data || !service || !staff || !date || tab!=="Book" || step!==3) return;
    const controller = new AbortController();
    const timer = setTimeout(()=>{setSlotLoading(true);setSlots([]);setStart("");},0);
    fetch(
      `/api/availability?service=${encodeURIComponent(service)}&staff=${encodeURIComponent(staff)}&date=${date}&ignore=${reschedule}`,
      { signal: controller.signal },
    )
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw Error(d.error);
        return d;
      })
      .then((s) => {
        if(controller.signal.aborted)return;
        clearTimeout(timer);
        setSlotLoading(false);setSlots(s);
        setStart("");
      })
      .catch((e) => {
        if (e.name !== "AbortError") {
          clearTimeout(timer);setSlotLoading(false);setError(e.message);
          setSlots([]);
        }
      });
    return () => {clearTimeout(timer);controller.abort();};
  }, [service, staff, date, reschedule, data, tab, step]);
  async function action(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
      if ((e as { status?:number }).status === 409) {setStart("");setSlots([]);await reload();}
    } finally {
      setBusy(false);
    }
  }
  async function saveEditor(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!edit) return;
    const form = new FormData(e.currentTarget);
    const body: Record<string, unknown> = Object.fromEntries(form);
    if (edit.kind === "services") {
      body.price = Number(body.price);
      body.duration = Number(body.duration);
      body.active = form.get("active") === "on";
    }
    if (edit.kind === "staff") {
      body.start_min = minute(String(body.start));
      body.end_min = minute(String(body.end));
      body.days = form.getAll("days").map(Number);
      body.active = form.get("active") === "on";
    }
    await action(async () => {
      await api(
        edit.kind + (edit.record.id ? "/" + edit.record.id : ""),
        edit.record.id ? "PATCH" : "POST",
        body,
      );
      setEdit(null);
      setNotice("Changes saved.");
      await reload();
    });
  }
  const admin = data?.user.role === "admin";
  const management = !!data && data.user.role !== "customer";
  const today = data ? dayKey(new Date(),data.workspace.timezone) : "";
  const completed = data?.appointments.filter(a=>a.status==="completed") || [];
  async function switchRole(role:string) {
    await action(async()=>{await api("login","POST",{email:role+"@reserva.demo",password:"ReservaDemo!2026"});navigate(role==="customer"?"Book":"Overview");setStep(1);setReschedule("");setStart("");setSlots([]);setData(null);await reload();});
  }
  const appointments =
    data?.appointments.filter(
      (a) =>
        (status === "all" || a.status === status) &&
        (tab!=="Overview"||admin||dayKey(a.starts_at,data.workspace.timezone)===today) &&
        `${a.customer_name} ${a.service_name} ${a.staff_name}`
          .toLowerCase()
          .includes(query.toLowerCase()),
    ).sort((a,b)=>tab==="Overview"&&!admin?Date.parse(a.starts_at)-Date.parse(b.starts_at):Date.parse(b.starts_at)-Date.parse(a.starts_at)) || [];
  const serviceItem = data?.services.find((s) => s.id === service);
  const selectedStylist = data?.staff.find(s=>s.id===staff);
  const roleName = admin?"Administrator":management?"Front desk / Staff":"Customer";
  const identityName = data?.user.role==="customer"?(data.customers[0]?.name || data.user.name):(data?.user.name.split(" — ")[0]||"");
  const todayAppointments=data?.appointments.filter(a=>dayKey(a.starts_at,data.workspace.timezone)===today)||[];
  const pendingToday=todayAppointments.filter(a=>a.status==="confirmed");
  const nextAppointment=pendingToday.filter(a=>Date.parse(a.starts_at)>=now).sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at))[0];
  const formatted = (s: string) =>
    new Intl.DateTimeFormat("en-GB", {
      timeZone: data?.workspace.timezone || "Asia/Jakarta",
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(s));
  return (
    <div className={"reserva "+(management?"management-shell":"")}>
      <div className="demo-banner">
        Independent portfolio demonstration · Synthetic data · Your private
        sandbox expires after 48 hours · No actual bookings or payments
      </div>
      <header>
        <Link href="/" className="brand">
          reserva<span>MAKE TIME FOR YOURSELF</span>
        </Link>
        <div>
          {data ? (
            <>
              <div className="identity-chip"><span className="identity-avatar">{identityName?.split(" ").map(v=>v[0]).slice(0,2).join("")}</span><div><strong>{identityName}</strong><small>{roleName}{management?" · Demo account":""}</small></div></div>
              <button aria-expanded={showLogin} disabled={busy} onClick={() => {setShowLogin(!showLogin);setError("");setNotice("");}}>
                Switch demo role ↗
              </button>
            </>
          ) : (
            <span>Appointment studio</span>
          )}
        </div>
      </header>
      {loading ? (
        <main className="welcome">
          <p role="status">Opening the studio…</p>
        </main>
      ) : !data ? (
        <main className="demo-home">
          <section className="demo-hero">
            <div><span className="eyebrow">RESERVA / APPOINTMENT &amp; STUDIO MANAGEMENT</span>
            <h1>Better bookings.<br/><em>Smoother operations.</em></h1>
            <p>A complete appointment experience for a fictional grooming studio. Book a service or explore the tools that keep the business running.</p></div>
            <div className="demo-hero-mark" aria-hidden="true"><span>R</span><small>RUANG STUDIO<br/>CARE / CRAFT / CONFIDENCE</small></div>
          </section>
          <section aria-labelledby="demo-experience"><div className="demo-section-heading"><h2 id="demo-experience">Choose your experience</h2><span>Three roles · One private workspace</span></div>
          <div className="demo-entry-grid">{[{role:"customer",number:"01",title:"Customer",desc:"Choose a service, stylist and time. Manage your own bookings.",cta:"Book a service"},{role:"staff",number:"02",title:"Front desk",desc:"Coordinate appointments, daily schedules and customer records.",cta:"Open staff workspace"},{role:"admin",number:"03",title:"Administrator",desc:"Manage services, stylist availability and business performance.",cta:"Open admin workspace"}].map(r=><button className="demo-entry" key={r.role} disabled={busy} onClick={()=>void action(async()=>{await api("demo","POST",{});if(r.role!=="customer")await api("login","POST",{email:r.role+"@reserva.demo",password:"ReservaDemo!2026"});navigate(r.role==="customer"?"Book":"Overview");await reload();})}><span className="eyebrow">{r.number} / DEMO ROLE</span><strong>{r.title}</strong><small>{r.desc}</small><span className="demo-entry-cta">{busy?"Opening workspace…":r.cta+" →"}</span></button>)}</div></section>
          <div className="demo-home-note"><strong>Designed for exploration.</strong><span>Private synthetic workspace · Real scheduling logic · No registration or real payments</span></div>
          {error&&<p className="error" role="alert">{error}</p>}
        </main>
      ) : (
        <>
          <div className="app-shell"><nav className="tabs" aria-label="Workspace">{management && <div className="sidebar-intro"><span className="eyebrow">WORKSPACE</span><strong>{data.workspace.name}</strong><small>{admin?"Business management":"Front desk operations"}</small></div>}
            {(data.user.role === "customer"
              ? ["Book", "My appointments"]
              : [
                  "Overview",
                  "Calendar",
                  "Book",
                  "Appointments",
                  "Customers",
                  ...(admin ? ["Services", "Team", "Settings"] : []),
                ]
            ).map((t) => (
              <button
                key={t}
                aria-current={tab === t ? "page" : undefined}
                disabled={busy} onClick={() => navigate(t)}
              >
                {management&&<span aria-hidden="true" className="nav-icon">{({Overview:"▦",Calendar:"▤",Book:"＋",Appointments:"☷",Customers:"◎",Services:"✂",Team:"◉",Settings:"⚙"} as Record<string,string>)[t]}</span>}{management&&t==="Book"?"New booking":t}
              </button>
            ))}
          </nav>
          <main className="workspace" aria-busy={busy}>
            {error && (
              <div className="error feedback" role="alert"><span>{error}</span><button aria-label="Dismiss error" onClick={()=>setError("")}>×</button></div>
            )}
            {notice && (
              <div className="success feedback" role="status"><span>{notice}</span><button aria-label="Dismiss message" onClick={()=>setNotice("")}>×</button></div>
            )}
            {showLogin && (
              <section className="panel role-picker" aria-label="Switch demo role"><div><h2>Explore the studio as…</h2><p>All roles share your private synthetic workspace. No real account is required.</p></div><div className="role-options">{[{role:"customer",title:"Customer",desc:"Book a service"},{role:"staff",title:"Front desk / Staff",desc:"Coordinate appointments for the studio"},{role:"admin",title:"Administrator",desc:"Run the studio"}].map(r=><button key={r.role} disabled={busy||data.user.role===r.role} onClick={()=>void switchRole(r.role)}><strong>{r.title}{data.user.role===r.role?" · Current":" ↗"}</strong><small>{r.desc}</small></button>)}</div></section>
            )}
            {tab === "Book" && (
              <>
                <div className="page-title">
                  <div>
                    <span className="eyebrow">{management?"STUDIO OPERATIONS":"A MOMENT, JUST FOR YOU"}</span>
                    <h1>
                      {reschedule ? "Find a new time." : management?"Create an appointment":"Your next good day."}
                    </h1>
                  </div>
                  <p>
                    Ruang Grooming Studio
                    <br />
                    <strong>{data.workspace.timezone}</strong>
                  </p>
                </div>
                <div className="booking-layout">
                  <section>
                    <div className="booking-steps" aria-label="Booking progress">{["Service","Stylist","Date & time"].map((label,i)=><button key={label} aria-current={step===i+1?"step":undefined} disabled={i+1>step} onClick={()=>{if(step!==i+1){setStart("");setStep(i+1);}}}>{i+1}. {label}</button>)}</div>
                    {step===1 && <div className="booking-step"><div className="step-title">
                      <b>01</b>
                      <h2>{management?"Select service":"Choose your service"}</h2>
                    </div>
                    <div className="service-list">
                      {data.services
                        .filter((s) => s.active)
                        .map((s, i) => (
                          <button
                            className={
                              "service-card " +
                              (service === s.id ? "selected" : "")
                            }
                            aria-pressed={service === s.id}
                            key={s.id}
                            onClick={() => {if(service!==s.id){setService(s.id);setStart("");setSlots([]);}}}
                          >
                            <span className="service-icon" aria-hidden="true">
                              {["✂", "◌", "✧"][i % 3]}
                            </span>
                            <div>
                              <h3>{s.name}</h3>
                              <p>{s.description}</p>
                              <small>{s.duration} minutes</small>
                            </div>
                            <strong>{money(s.price)}</strong>
                          </button>
                        ))}
                    </div>
                    <button className="primary step-next" disabled={!service} onClick={()=>setStep(2)}>Continue to stylist →</button></div>}
                    {step===2 && <div className="booking-step"><div className="step-title">
                      <b>02</b>
                      <h2>Select a stylist</h2>
                    </div>
                    <div className="staff-list">
                      {data.staff
                        .filter((s) => s.active)
                        .map((s, i) => (
                          <button
                            key={s.id}
                            aria-pressed={staff === s.id}
                            className={staff === s.id ? "selected" : ""}
                            onClick={() => {if(staff!==s.id){setStaff(s.id);setStart("");setSlots([]);}}}
                          >
                            <span className={"avatar a" + i}>
                              {s.name.slice(0, 1)}
                            </span>
                            <strong>{s.name}</strong><small className="stylist-label">Stylist</small>
                            <small>{s.specialty}</small>
                          </button>
                        ))}
                    </div>
                    <div className="step-actions"><button onClick={()=>setStep(1)}>← Back</button><button className="primary" disabled={!staff} onClick={()=>{setStart("");setSlots([]);setStep(3);}}>Continue to time →</button></div></div>}
                    {step===3 && <div className="booking-step"><div className="step-title">
                      <b>03</b>
                      <h2>Select date and time</h2>
                    </div>
                    <div className="date-strip">{Array.from({length:7},(_,i)=>shiftDay(today,i)).map(d=><button key={d} aria-pressed={date===d} onClick={()=>{if(date!==d){setDate(d);setStart("");setSlots([]);}}}><small>{dayLabel(d,{weekday:"short"})}</small><strong>{dayLabel(d,{day:"numeric"})}</strong><small>{dayLabel(d,{month:"short"})}</small></button>)}</div>
                    <label className="date-label">
                      Appointment date
                      <input
                        type="date"
                        value={date}
                        min={today} max={shiftDay(today,60)} onChange={(e) => {if(date!==e.target.value){setDate(e.target.value);setStart("");setSlots([]);}}}
                      />
                    </label>
                    <section className="availability-info" aria-label="Availability rules"><div><span>Studio hours</span><strong>{time(data.workspace.open_min)}–{time(data.workspace.close_min)}</strong></div><div><span>{selectedStylist?.name||"Stylist"}’s working hours</span><strong>{selectedStylist?selectedStylist.days.includes(new Date(date+"T12:00:00Z").getUTCDay())?`${time(selectedStylist.start_min)}–${time(selectedStylist.end_min)}`:"Not working this day":"—"}</strong></div><div><span>Service duration</span><strong>{serviceItem?.duration||0} min</strong></div><p>Only future times that fit the full service within studio and stylist working hours are shown. Existing reservations block overlapping times. Times shown in {data.workspace.timezone}.</p></section>
                    <div className="slot-groups" aria-label="Available time slots">{[{name:"Early morning",from:0,to:360},{name:"Morning",from:360,to:720},{name:"Afternoon",from:720,to:1020},{name:"Evening",from:1020,to:1440}].map(group=>{const groupSlots=slots.filter(s=>minute(s.label)>=group.from&&minute(s.label)<group.to);return groupSlots.length>0?<section key={group.name}><h3>{group.name}<small>{groupSlots.length} available</small></h3><div className="slots">{groupSlots.map(s=><button key={s.start} aria-pressed={start===s.start} onClick={()=>setStart(s.start)}>{s.label}</button>)}</div></section>:null;})}</div>
                    {slotLoading && <p role="status">Checking available times…</p>}
                    {!slotLoading && !slots.length && (
                      <p className="muted">
                        No available times for this day. Try another date or
                        stylist.
                      </p>
                    )}
                  <div className="step-actions"><button onClick={()=>setStep(2)}>← Back</button></div></div>}
                  </section>
                  <aside className="summary panel">
                    <span className="eyebrow">YOUR APPOINTMENT</span>
                    <h2>
                      Appointment summary
                    </h2>
                    <hr />
                    <dl className="summary-details"><div><dt>Service</dt><dd>{serviceItem?.name||"Not selected"}</dd></div><div><dt>Stylist</dt><dd>{data.staff.find(s=>s.id===staff)?.name||"Not selected"}</dd></div><div><dt>Duration</dt><dd>{serviceItem?`${serviceItem.duration} minutes`:"—"}</dd></div><div><dt>Date &amp; time</dt><dd>{start?formatted(start):"Not selected"}</dd></div><div><dt>Ends at</dt><dd>{start&&serviceItem?formatted(new Date(Date.parse(start)+serviceItem.duration*60000).toISOString()):"—"}</dd></div>{!management&&<div><dt>Customer</dt><dd>{identityName}</dd></div>}</dl>
                    {data.user.role !== "customer" && (
                      <label>
                        Customer
                        <select
                          value={customer}
                          disabled={!!reschedule}
                          onChange={(e) => setCustomer(e.target.value)}
                        >
                          {data.customers.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <div className="total">
                      <span>Service total</span>
                      <strong>{money(serviceItem?.price || 0)}</strong>
                    </div>
                    {step===3&&<button
                      className="primary"
                      disabled={busy || slotLoading || !start || step!==3 || (management && !customer)}
                      onClick={() =>
                        void action(async () => {
                          const result = await api(
                            "appointments" +
                              (reschedule ? "/" + reschedule : ""),
                            reschedule ? "PATCH" : "POST",
                            {
                              service_id: service,
                              staff_id: staff,
                              starts_at: start,
                              customer_id: customer,
                            },
                          );
                          setNotice(
                            `Appointment ${reschedule ? "rescheduled" : "confirmed"} · ${result.id.slice(0, 8)}. No real reservation or payment was made.`,
                          );
                          setReschedule("");setStep(1);
                          setTab(
                            data.user.role === "customer"
                              ? "My appointments"
                              : "Appointments",
                          );
                          await reload();
                        })
                      }
                    >
                      {busy
                        ? "Confirming…"
                        : reschedule
                          ? "Confirm new time"
                          : "Confirm demo appointment ↗"}
                    </button>}
                    {reschedule && (
                      <button onClick={() => navigate(management?"Appointments":"My appointments")}>
                        Cancel reschedule
                      </button>
                    )}
                    <small>
                      Availability is checked again on the server. Prices are
                      synthetic; no payment is collected.
                    </small>
                  </aside>
                </div>
              </>
            )}
            {[
              "Overview",
              "Calendar",
              "Appointments",
              "My appointments",
            ].includes(tab) && (
              <>
                <div className="page-title">
                  <div>
                    <span className="eyebrow">THE STUDIO, AT A GLANCE</span>
                    <h1>
                      {tab === "Overview"
                        ? admin?"Business overview":"Front desk overview"
                        : tab === "Calendar"
                          ? "Appointment calendar"
                          : tab==="My appointments"?"My appointments":"Appointments"}
                    </h1>
                  </div>
                  <button className="primary" onClick={() => {navigate("Book");setStep(1);setReschedule("");setStart("");}}>
                    New appointment +
                  </button>
                </div>
                {tab === "Overview" && !admin && <div className="stats"><article><span>Today&apos;s appointments</span><strong>{todayAppointments.length}</strong></article><article><span>Today&apos;s confirmed</span><strong>{pendingToday.length}</strong></article><article><span>Next appointment</span><strong>{nextAppointment?clock(nextAppointment.starts_at,data.workspace.timezone):"—"}</strong><small>{nextAppointment?.customer_name||"No upcoming bookings today"}</small></article></div>}
                {tab === "Overview" && admin && (
                  <div className="stats">
                    <article>
                      <span>Confirmed appointments</span>
                      <strong>
                        {
                          data.appointments.filter(
                            (a) => a.status === "confirmed",
                          ).length
                        }
                      </strong>
                    </article>
                    <article>
                      <span>Completed service value</span>
                      <strong>
                        {money(
                          data.appointments
                            .filter((a) => a.status === "completed")
                            .reduce((s, a) => s + a.price, 0),
                        )}
                      </strong>
                    </article>
                    <article>
                      <span>Customers</span>
                      <strong>{data.customers.length}</strong>
                    </article>
                  </div>
                )}
                {tab === "Overview" && admin && <section className="panel analytics"><div><span className="eyebrow">LAST 7 DAYS</span><h2>Completed service value</h2><p>Based on completed synthetic appointments, not payments.</p></div><div className="daily-bars">{Array.from({length:7},(_,i)=>shiftDay(today,i-6)).map(d=>{const total=completed.filter(a=>dayKey(a.starts_at,data.workspace.timezone)===d).reduce((n,a)=>n+a.price,0);const max=Math.max(1,...Array.from({length:7},(_,i)=>completed.filter(a=>dayKey(a.starts_at,data.workspace.timezone)===shiftDay(today,i-6)).reduce((n,a)=>n+a.price,0)));return <div className="daily-bar" key={d}><small>{money(total)}</small><div className="bar-track"><div style={{height:Math.round(total/max*100)+"%"}}/></div><span>{dayLabel(d,{weekday:"short"})}</span></div>})}</div></section>}
                {tab === "Calendar" && <WeekCalendar data={data} appointments={appointments} onSelect={a=>{navigate("Appointments");setSelectedAppointment(a.id);}}/>}
                {tab !== "Calendar" && <>{tab==="Overview"&&!admin&&<div className="section-heading"><h2>Today&apos;s schedule</h2><button onClick={()=>navigate("Appointments")}>All appointments →</button></div>}{!management&&<div className="customer-filters" aria-label="Appointment status filter">{[{value:"all",name:"All"},{value:"confirmed",name:"Confirmed"},{value:"completed",name:"Completed"},{value:"cancelled",name:"Cancelled"},{value:"no-show",name:"No-show"}].map(f=><button key={f.value} aria-pressed={status===f.value} onClick={()=>setStatus(f.value)}>{f.name}</button>)}</div>}<div className="toolbar">
                  <label>
                    Search appointments
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Customer, stylist, service"
                    />
                  </label>
                  <label>
                    Status
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value)}
                    >
                      {[
                        "all",
                        "confirmed",
                        "completed",
                        "cancelled",
                        "no-show",
                      ].map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                </div>
                {selectedAppointment && <button className="clear-filter" onClick={()=>setSelectedAppointment("")}>Showing selected appointment · Show all ×</button>}
                {appointments.filter(a=>!selectedAppointment||a.id===selectedAppointment).length ? (
                  <div className="appointment-list">{management && <div className="list-heading"><span>Date / time</span><span>Service</span><span>Customer</span><span>Stylist</span><span>Status / value</span><span>Actions</span></div>}
                    {appointments.filter(a=>!selectedAppointment||a.id===selectedAppointment).map((a) => (
                      <article className="appointment panel" key={a.id}>
                        <div className="date-block">
                          {new Intl.DateTimeFormat("en", {
                            timeZone: data.workspace.timezone,
                            day: "2-digit",
                            month: "short",
                          }).format(new Date(a.starts_at))}
                          <small>
                            {new Intl.DateTimeFormat("en-GB", {
                              timeZone: data.workspace.timezone,
                              hour: "2-digit",
                              minute: "2-digit",
                            }).format(new Date(a.starts_at))}
                          </small>
                        </div>
                        {management?<><div className="table-service"><strong>{a.service_name}</strong><small>{Math.round((Date.parse(a.ends_at)-Date.parse(a.starts_at))/60000)} min</small></div><div className="table-person"><small>Customer</small><strong>{a.customer_name}</strong></div><div className="table-person"><small>Stylist</small><strong>{a.staff_name}</strong></div><div className="table-value"><span className={"badge "+a.status}>{a.status}</span><small>{money(a.price)}</small></div></>:<div className="appointment-info">
                          <span className={"badge " + a.status}>
                            {a.status}
                          </span>
                          <h3>{a.service_name}</h3>
                          <p>
                            Stylist: {a.staff_name} · Customer: {a.customer_name}
                          </p>
                          <small>
                            {formatted(a.starts_at)} · {money(a.price)}
                          </small>
                        </div>}
                        {a.status === "confirmed" && (
                          <div className="appointment-actions">
                            <button
                              onClick={() => {
                                navigate("Book");setReschedule(a.id);
                                setService(a.service_id);
                                setStaff(a.staff_id);setCustomer(a.customer_id);setDate(dayKey(a.starts_at,data.workspace.timezone));setStart("");setSlots([]);setStep(3);
                              }}
                            >
                              Reschedule ↗
                            </button>
                            <button disabled={busy}
                              onClick={() => {
                                if(!window.confirm("Cancel this demo appointment?"))return;
                                void action(async () => {
                                  await api("appointments/" + a.id, "PATCH", {
                                    status: "cancelled",
                                  });
                                  setNotice("Appointment cancelled.");
                                  await reload();
                                });
                              }}
                            >
                              Cancel appointment
                            </button>
                            {data.user.role !== "customer" && (Date.parse(a.starts_at)>now?<small className="status-lock">Complete / no-show available from {formatted(a.starts_at)}.</small>:
                              <select
                                disabled={busy}
                                title="Update appointment status"
                                aria-label={"Update status " + a.id}
                                defaultValue=""
                                onChange={(e) => {
                                  const nextStatus=e.target.value;e.target.value="";
                                  if (nextStatus)
                                    void action(async () => {
                                      await api(
                                        "appointments/" + a.id,
                                        "PATCH",
                                        { status: nextStatus },
                                      );
                                      setNotice("Appointment status updated.");await reload();
                                    });
                                }}
                              >
                                <option value="">Update status</option>
                                <option value="completed">Completed</option>
                                <option value="no-show">No-show</option>
                              </select>
                            )}
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="empty">
                    <h2>Your calendar has room.</h2>
                    <p>
                      Create a demo appointment to see the complete workflow.
                    </p>
                  </div>
                )}</>}
              </>
            )}
            {["Services", "Team", "Customers"].includes(tab) && (
              <>
                <div className="page-title">
                  <div>
                    <span className="eyebrow">STUDIO MANAGEMENT</span>
                    <h1>
                      {tab === "Team"
                        ? "Team & availability"
                        : tab === "Services"
                          ? "Services"
                          : "Customers"}
                    </h1>
                  </div>
                  {admin && (
                    <button
                      className="primary"
                      onClick={() =>
                        setEdit({
                          kind: tab === "Team" ? "staff" : tab.toLowerCase(),
                          record: {},
                        })
                      }
                    >
                      Add{" "}
                      {tab === "Team"
                        ? "staff member"
                        : tab === "Services"
                          ? "service"
                          : "customer"}{" "}
                      +
                    </button>
                  )}
                </div>
                <label className="search">
                  Search
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search by name"
                  />
                </label>
                <div className="management-grid v3-records"><div className="record-heading"><span>{tab==="Team"?"Stylist":tab==="Services"?"Service":"Customer"}</span><span>{tab==="Team"?"Specialty":tab==="Services"?"Description":"Email"}</span><span>{tab==="Team"?"Working hours / days":tab==="Services"?"Price / duration / status":"Appointments"}</span>{admin&&<span>Actions</span>}</div>
                  {(tab === "Team"
                    ? data.staff
                    : tab === "Services"
                      ? data.services
                      : data.customers
                  )
                    .filter((r) =>
                      r.name.toLowerCase().includes(query.toLowerCase()),
                    )
                    .map((r) => (
                      <article className="panel" key={r.id}>
                        <h2>{r.name}</h2>
                        <p>
                          {"description" in r
                            ? r.description
                            : "specialty" in r
                              ? r.specialty
                              : r.email}
                        </p>
                        {"price" in r && (
                          <p>
                            {money(r.price)} · {r.duration} minutes ·{" "}
                            {r.active ? "Active" : "Hidden"}
                          </p>
                        )}
                        {"days" in r && (
                          <p>
                            {time(r.start_min)}–{time(r.end_min)} ·{" "}
                            {r.days
                              .map(
                                (d) =>
                                  [
                                    "Sun",
                                    "Mon",
                                    "Tue",
                                    "Wed",
                                    "Thu",
                                    "Fri",
                                    "Sat",
                                  ][d],
                              )
                              .join(", ")}
                          </p>
                        )}
                        {tab === "Customers" && (
                          <p>
                            {
                              data.appointments.filter(
                                (a) => a.customer_id === r.id,
                              ).length
                            }{" "}
                            appointments
                          </p>
                        )}
                        {admin && (
                          <button
                            onClick={() =>
                              setEdit({
                                kind:
                                  tab === "Team" ? "staff" : tab.toLowerCase(),
                                record: { ...r },
                              })
                            }
                          >
                            Edit details ↗
                          </button>
                        )}
                      </article>
                    ))}
                </div>
              </>
            )}
            {edit && (
              <form className="panel editor" onSubmit={saveEditor}>
                <div className="section-heading">
                  <h2>
                    {edit.record.id ? "Edit" : "Add"} {edit.kind}
                  </h2>
                  <button type="button" onClick={() => setEdit(null)}>
                    Close ×
                  </button>
                </div>
                <label>
                  Name
                  <input
                    name="name"
                    required
                    minLength={2}
                    maxLength={80}
                    defaultValue={String(edit.record.name || "")}
                  />
                </label>
                {edit.kind === "customers" ? (
                  <label>
                    Email
                    <input
                      name="email"
                      type="email"
                      required
                      defaultValue={String(edit.record.email || "")}
                    />
                  </label>
                ) : edit.kind === "services" ? (
                  <>
                    <label>
                      Description
                      <textarea
                        name="description"
                        required
                        minLength={5}
                        maxLength={300}
                        defaultValue={String(edit.record.description || "")}
                      />
                    </label>
                    <label>
                      Price (IDR)
                      <input
                        name="price"
                        type="number"
                        min="0"
                        max="100000000"
                        required
                        defaultValue={Number(edit.record.price || 150000)}
                      />
                    </label>
                    <label>
                      Duration (minutes)
                      <input
                        name="duration"
                        type="number"
                        min="15"
                        max="180"
                        step="15"
                        required
                        defaultValue={Number(edit.record.duration || 45)}
                      />
                    </label>
                  </>
                ) : (
                  <>
                    <label>
                      Specialty
                      <input
                        name="specialty"
                        required
                        defaultValue={String(
                          edit.record.specialty || "Precision grooming",
                        )}
                      />
                    </label>
                    <label>
                      Available from
                      <input
                        name="start"
                        type="time"
                        required
                        step="900"
                        defaultValue={time(
                          Number(edit.record.start_min ?? 540),
                        )}
                      />
                    </label>
                    <label>
                      Available until
                      <input
                        name="end"
                        type="time"
                        required
                        step="900"
                        defaultValue={time(Number(edit.record.end_min ?? 1080))}
                      />
                    </label>
                    <fieldset>
                      <legend>Working days</legend>
                      {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(
                        (d, i) => (
                          <label className="inline" key={d}>
                            <input
                              type="checkbox"
                              name="days"
                              value={i}
                              defaultChecked={(
                                (edit.record.days as number[]) || [
                                  1, 2, 3, 4, 5, 6,
                                ]
                              ).includes(i)}
                            />
                            {d}
                          </label>
                        ),
                      )}
                    </fieldset>
                  </>
                )}
                {edit.kind !== "customers" && (
                  <label className="inline">
                    <input
                      type="checkbox"
                      name="active"
                      defaultChecked={edit.record.active !== false}
                    />
                    Available for new bookings
                  </label>
                )}
                <button className="primary" disabled={busy}>
                  Save changes
                </button>
              </form>
            )}
            {tab === "Settings" && admin && (
              <section>
                <div className="page-title">
                  <h1>Studio settings</h1>
                </div>
                <form
                  className="panel editor"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const d = new FormData(e.currentTarget);
                    void action(async () => {
                      await api("settings", "PATCH", {
                        timezone: d.get("timezone"),
                        open_min: minute(String(d.get("open"))),
                        close_min: minute(String(d.get("close"))),
                      });
                      setNotice(
                        "Operating hours saved. Existing reservations are preserved.",
                      );
                      await reload();
                    });
                  }}
                >
                  <label>
                    Business timezone
                    <select
                      name="timezone"
                      defaultValue={data.workspace.timezone}
                    >
                      {[
                        "Asia/Jakarta",
                        "Asia/Singapore",
                        "Asia/Tokyo",
                        "Europe/London",
                        "America/New_York",
                      ].map((z) => (
                        <option key={z}>{z}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Opens
                    <input
                      name="open"
                      type="time"
                      step="900"
                      required
                      defaultValue={time(data.workspace.open_min)}
                    />
                  </label>
                  <label>
                    Closes
                    <input
                      name="close"
                      type="time"
                      step="900"
                      required
                      defaultValue={time(data.workspace.close_min)}
                    />
                  </label>
                  <p>
                    Availability is the intersection of business hours, staff
                    working days, and unoccupied time. Existing bookings retain
                    their original absolute times.
                  </p>
                  <button className="primary" disabled={busy}>
                    Save operating hours
                  </button>
                </form>
              </section>
            )}
          </main></div>
        </>
      )}
      <footer>
        <span>reserva / Ruang Studio</span>
        <span>Fictional business. Real scheduling logic.</span>
      </footer>
    </div>
  );
}
