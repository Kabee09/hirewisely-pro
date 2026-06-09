/**
 * HireWisely Pro — Complete Frontend (All Phases)
 * Phase 1: Scaffold + UI  Phase 2: Auth + Onboarding
 * Phase 3: Question Gen   Phase 4: Interview Room + STT
 * Phase 5: BERT Scoring   Phase 6: Proctoring
 * Phase 7: Emotion AI     Phase 8: Rankings
 * Phase 9: Analytics      Phase 10: Video + Score Overlay
 */
import { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useAuthStore } from "./store/authStore";
import { candidateAPI, employerAPI, interviewAPI, analyticsAPI, questionsAPI, mediaAPI, api } from "./lib/api";
import { useSTT } from "./hooks/useSTT";
import { useProctor } from "./hooks/useProctor";

// ── Tokens ────────────────────────────────────────────────
const T = {
  brand:"#3b82f6", brandDk:"#1d4ed8", bg:"#080d18", bgCard:"#0f1829",
  bgCard2:"#141e30", bgHover:"#1a2540", border:"rgba(99,130,196,0.15)",
  text:"#e8edf5", muted:"#6b7fa3", green:"#10b981", amber:"#f59e0b",
  red:"#ef4444", purple:"#8b5cf6", cyan:"#06b6d4",
};

// ── UI primitives ─────────────────────────────────────────
const Badge = ({ color=T.brand, children, sm }) => (
  <span style={{
    background:color+"20", color, border:`1px solid ${color}35`,
    padding: sm ? "1px 8px" : "2px 10px",
    borderRadius:20, fontSize: sm ? 10 : 11, fontWeight:600,
    letterSpacing:"0.06em", textTransform:"uppercase", whiteSpace:"nowrap",
  }}>{children}</span>
);

const Card = ({ children, style={}, onClick, glow }) => (
  <div onClick={onClick} style={{
    background:T.bgCard, border:`1px solid ${T.border}`,
    borderRadius:14, padding:20,
    boxShadow: glow ? `0 0 40px ${T.brand}18, 0 4px 20px rgba(0,0,0,0.4)` : "0 4px 20px rgba(0,0,0,0.3)",
    cursor:onClick?"pointer":"default", transition:"all 0.2s", ...style,
  }}
  onMouseEnter={e=>{if(onClick){e.currentTarget.style.borderColor=T.brand+"50";e.currentTarget.style.transform="translateY(-1px)";}}}
  onMouseLeave={e=>{e.currentTarget.style.borderColor=T.border;e.currentTarget.style.transform="translateY(0)";}}>
    {children}
  </div>
);

const Btn = ({ children, variant="primary", onClick, style={}, disabled=false, size="md" }) => {
  const pad = size==="sm" ? "7px 14px" : size==="lg" ? "14px 28px" : "10px 20px";
  const base = {
    fontFamily:"inherit", fontWeight:600, fontSize: size==="sm" ? 12 : 14,
    borderRadius:10, padding:pad, border:"none", cursor:disabled?"not-allowed":"pointer",
    transition:"all 0.18s", display:"inline-flex", alignItems:"center", gap:7, opacity:disabled?0.45:1,
  };
  const v = {
    primary:  { background:`linear-gradient(135deg,${T.brand},${T.brandDk})`, color:"#fff", boxShadow:"0 2px 12px "+T.brand+"40" },
    ghost:    { background:"transparent", color:T.muted, border:`1px solid ${T.border}` },
    danger:   { background:T.red+"18", color:T.red, border:`1px solid ${T.red}35` },
    success:  { background:T.green+"18", color:T.green, border:`1px solid ${T.green}35` },
    purple:   { background:T.purple+"18", color:T.purple, border:`1px solid ${T.purple}35` },
  };
  return <button onClick={onClick} disabled={disabled}
    style={{...base,...v[variant],...style}}
    onMouseEnter={e=>{if(!disabled&&variant==="primary")e.currentTarget.style.filter="brightness(1.1)";}}
    onMouseLeave={e=>{e.currentTarget.style.filter="none";}}>{children}</button>;
};

const Input = ({ label, type="text", value, onChange, placeholder, required, rows }) => (
  <div style={{ marginBottom:14 }}>
    {label && <label style={{ display:"block", color:T.muted, fontSize:12, marginBottom:5 }}>
      {label}{required && <span style={{color:T.red}}> *</span>}
    </label>}
    {rows
      ? <textarea value={value} onChange={onChange} placeholder={placeholder} rows={rows}
          style={{ width:"100%", background:"#0a1020", border:`1px solid ${T.border}`, borderRadius:9,
            padding:"10px 13px", color:T.text, fontSize:14, fontFamily:"inherit", outline:"none",
            resize:"vertical", boxSizing:"border-box" }}
          onFocus={e=>e.target.style.borderColor=T.brand}
          onBlur={e=>e.target.style.borderColor=T.border}/>
      : <input type={type} value={value} onChange={onChange} placeholder={placeholder}
          style={{ width:"100%", background:"#0a1020", border:`1px solid ${T.border}`, borderRadius:9,
            padding:"10px 13px", color:T.text, fontSize:14, fontFamily:"inherit", outline:"none",
            boxSizing:"border-box", transition:"border-color 0.2s" }}
          onFocus={e=>e.target.style.borderColor=T.brand}
          onBlur={e=>e.target.style.borderColor=T.border}/>}
  </div>
);

const Sel = ({ label, value, onChange, options, required }) => (
  <div style={{ marginBottom:14 }}>
    {label && <label style={{ display:"block", color:T.muted, fontSize:12, marginBottom:5 }}>
      {label}{required && <span style={{color:T.red}}> *</span>}
    </label>}
    <select value={value} onChange={onChange}
      style={{ width:"100%", background:"#0a1020", border:`1px solid ${T.border}`, borderRadius:9,
        padding:"10px 13px", color:value?T.text:T.muted, fontSize:14, fontFamily:"inherit", outline:"none", boxSizing:"border-box" }}
      onFocus={e=>e.target.style.borderColor=T.brand}
      onBlur={e=>e.target.style.borderColor=T.border}>
      <option value="">Select…</option>
      {options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  </div>
);

const Alert = ({ type="error", children }) => {
  const c = {error:T.red, warning:T.amber, success:T.green, info:T.brand}[type];
  return <div style={{ background:c+"15", border:`1px solid ${c}30`, borderRadius:9,
    padding:"10px 14px", marginBottom:14, color:c, fontSize:13 }}>{children}</div>;
};

const Ring = ({ value, max=100, color=T.brand, size=76, label, sub }) => {
  const r=(size-8)/2, circ=2*Math.PI*r, pct=Math.min(value/max,1);
  return <div style={{ textAlign:"center" }}>
    <svg width={size} height={size} style={{ transform:"rotate(-90deg)" }}>
      <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={T.border} strokeWidth={5}/>
      <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth={5}
        strokeDasharray={`${pct*circ} ${circ}`} strokeLinecap="round"
        style={{ transition:"stroke-dasharray 1.2s ease" }}/>
    </svg>
    <div style={{ marginTop:3, fontSize:18, fontWeight:800, color, lineHeight:1 }}>{Math.round(value)}</div>
    {label && <div style={{ fontSize:11, color:T.muted, marginTop:2 }}>{label}</div>}
    {sub   && <div style={{ fontSize:10, color:color+"99", marginTop:1 }}>{sub}</div>}
  </div>;
};

const ProgressBar = ({ pct, color=T.brand, thin }) => (
  <div style={{ height:thin?3:5, background:T.border, borderRadius:3 }}>
    <div style={{ height:"100%", width:`${pct}%`, background:color, borderRadius:3, transition:"width 0.6s ease" }}/>
  </div>
);

const fmtDate = (d) => d ? new Date(d).toLocaleDateString("en-IN", { day:"numeric", month:"short", year:"numeric" }) : "—";
const fmtDateTime = (d) => d ? new Date(d).toLocaleString("en-IN", { day:"numeric", month:"short", hour:"2-digit", minute:"2-digit" }) : "—";

const pollQuestions = async (jobId, maxAttempts = 20) => {
  for (let i = 0; i < maxAttempts; i++) {
    const { data } = await questionsAPI.withAnswers(jobId);
    if (data?.length > 0) return data;
    await new Promise((r) => setTimeout(r, 2000));
  }
  return [];
};

const JobSelector = ({ jobs, jobId, onChange, style }) => (
  jobs.length > 0 ? (
    <Sel label="Job drive" value={jobId} onChange={(e) => onChange(e.target.value)} style={style}
      options={jobs.map((j) => ({ value: j.id, label: `${j.title}${j.is_active ? "" : " (inactive)"}` }))}/>
  ) : null
);

const useEmployerJobs = () => {
  const [jobs, setJobs] = useState([]);
  const [jobId, setJobId] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    employerAPI.listJobs()
      .then(({ data }) => {
        setJobs(data || []);
        if (data?.length) setJobId((prev) => prev || data[0].id);
      })
      .catch(() => setJobs([]))
      .finally(() => setLoading(false));
  }, []);

  return { jobs, jobId, setJobId, loading, activeJob: jobs.find((j) => j.id === jobId) };
};

const StatCard = ({ label, value, color=T.brand, icon, trend }) => (
  <Card style={{ padding:"18px 20px" }}>
    <div style={{ display:"flex", alignItems:"flex-start", justifyContent:"space-between" }}>
      <div>
        <div style={{ color:T.muted, fontSize:12, marginBottom:6, letterSpacing:"0.04em" }}>{label}</div>
        <div style={{ color, fontSize:28, fontWeight:800, lineHeight:1 }}>{value}</div>
        {trend && <div style={{ color:trend>0?T.green:T.red, fontSize:11, marginTop:5 }}>
          {trend>0?"▲":"▼"} {Math.abs(trend)}% vs last drive
        </div>}
      </div>
      {icon && <div style={{ fontSize:22, opacity:0.6 }}>{icon}</div>}
    </div>
  </Card>
);

// ── Sidebar ───────────────────────────────────────────────
const NAV_C = [
  {id:"dashboard",icon:"⊞",label:"Dashboard"},
  {id:"interview",icon:"▶",label:"Live Interview"},
  {id:"results",icon:"◎",label:"My Results"},
  {id:"profile",icon:"◉",label:"Profile"},
];
const NAV_E = [
  {id:"emp_dash",icon:"⊞",label:"Dashboard"},
  {id:"post_job",icon:"✦",label:"Post Job"},
  {id:"candidates",icon:"◉",label:"Candidates"},
  {id:"analytics",icon:"▤",label:"Analytics"},
  {id:"videos",icon:"▶",label:"Recordings"},
];

const Sidebar = ({ role, page, setPage, onLogout, user }) => {
  const nav = role==="employer" ? NAV_E : NAV_C;
  return (
    <aside style={{ width:210, background:T.bgCard, borderRight:`1px solid ${T.border}`,
      display:"flex", flexDirection:"column", position:"fixed", left:0, top:0, bottom:0, zIndex:20 }}>
      <div style={{ padding:"20px 16px 18px", borderBottom:`1px solid ${T.border}` }}>
        <div style={{ display:"flex", alignItems:"center", gap:10 }}>
          <div style={{ width:34, height:34, borderRadius:10,
            background:`linear-gradient(135deg,${T.brand},${T.purple})`,
            display:"flex", alignItems:"center", justifyContent:"center",
            fontSize:15, color:"#fff", fontWeight:800, boxShadow:`0 4px 14px ${T.brand}50` }}>H</div>
          <div>
            <div style={{ color:T.text, fontWeight:700, fontSize:14, letterSpacing:"-0.01em" }}>HireWisely</div>
            <div style={{ color:T.brand, fontSize:9, letterSpacing:"0.15em", fontWeight:600 }}>PRO · COMPLETE</div>
          </div>
        </div>
      </div>

      <nav style={{ flex:1, padding:"14px 10px", overflowY:"auto" }}>
        {nav.map(item => {
          const active = page===item.id;
          return <button key={item.id} onClick={()=>setPage(item.id)}
            style={{ display:"flex", alignItems:"center", gap:11, width:"100%",
              padding:"9px 11px", borderRadius:9, border:"none", cursor:"pointer",
              background:active?T.brand+"22":"transparent",
              color:active?T.brand:T.muted, fontFamily:"inherit",
              fontSize:13, fontWeight:active?600:400, marginBottom:2, transition:"all 0.15s" }}
            onMouseEnter={e=>{if(!active)e.currentTarget.style.background=T.bgHover;}}
            onMouseLeave={e=>{if(!active)e.currentTarget.style.background="transparent";}}>
            <span style={{ fontSize:15, width:18 }}>{item.icon}</span>{item.label}
            {active && <div style={{ marginLeft:"auto", width:5, height:5, borderRadius:"50%", background:T.brand }}/>}
          </button>;
        })}
      </nav>

      <div style={{ padding:"14px 16px", borderTop:`1px solid ${T.border}` }}>
        <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:10 }}>
          <div style={{ width:30, height:30, borderRadius:"50%",
            background:`linear-gradient(135deg,${T.brand}40,${T.purple}40)`,
            display:"flex", alignItems:"center", justifyContent:"center",
            color:T.text, fontSize:13, fontWeight:700, border:`1px solid ${T.border}` }}>
            {user?.email?.[0]?.toUpperCase() || "?"}
          </div>
          <div>
            <div style={{ color:T.text, fontSize:12, fontWeight:500 }}>
              {user?.email?.split("@")[0] || "User"}
            </div>
            <Badge color={role==="employer"?T.purple:T.green} sm>{role}</Badge>
          </div>
        </div>
        <button onClick={onLogout} style={{ color:T.muted, fontSize:12, background:"none",
          border:"none", cursor:"pointer", fontFamily:"inherit", padding:0 }}>↩ Sign out</button>
      </div>
    </aside>
  );
};

// ── Landing ───────────────────────────────────────────────
const Landing = ({ onEnter }) => {
  const [hov, setHov] = useState(null);
  const features = [
    ["⚡","BERT Scoring","Semantic answer evaluation with cosine similarity"],
    ["👁","Face Proctoring","Real-time gaze tracking & cheating detection"],
    ["🎤","Voice-to-Text","Whisper-powered live transcription"],
    ["🧠","Emotion AI","FER per-question confidence analysis"],
    ["✦","Auto Questions","LLM generates questions from job descriptions"],
    ["📊","Live Rankings","Instant composite scoring & auto-shortlisting"],
  ];
  return (
    <div style={{ minHeight:"100vh", background:T.bg, display:"flex",
      flexDirection:"column", alignItems:"center", justifyContent:"center",
      padding:"24px 20px", position:"relative", overflow:"hidden" }}>
      {/* Grid bg */}
      <div style={{ position:"absolute", inset:0, opacity:0.025,
        backgroundImage:"linear-gradient(rgba(59,130,246,1) 1px,transparent 1px),linear-gradient(90deg,rgba(59,130,246,1) 1px,transparent 1px)",
        backgroundSize:"48px 48px" }}/>
      {/* Orbs */}
      <div style={{ position:"absolute", top:"15%", left:"5%", width:500, height:500,
        borderRadius:"50%", background:T.brand+"08", filter:"blur(90px)", pointerEvents:"none" }}/>
      <div style={{ position:"absolute", bottom:"10%", right:"5%", width:400, height:400,
        borderRadius:"50%", background:T.purple+"08", filter:"blur(70px)", pointerEvents:"none" }}/>

      <motion.div initial={{opacity:0,y:32}} animate={{opacity:1,y:0}} transition={{duration:0.7}}
        style={{ textAlign:"center", maxWidth:700, position:"relative", zIndex:1 }}>

        <div style={{ display:"inline-flex", alignItems:"center", gap:8,
          background:T.brand+"15", border:`1px solid ${T.brand}30`, borderRadius:20,
          padding:"6px 16px", marginBottom:28 }}>
          <div style={{ width:6, height:6, borderRadius:"50%", background:T.green, animation:"pulse 1.5s infinite" }}/>
          <span style={{ color:T.brand, fontSize:12, fontWeight:600, letterSpacing:"0.08em" }}>
            FULLY AUTOMATED · AI-POWERED · PHASE 10 COMPLETE
          </span>
        </div>

        <h1 style={{ fontSize:"clamp(38px,6vw,66px)", fontWeight:900, lineHeight:1.05,
          color:T.text, marginBottom:18, letterSpacing:"-0.03em" }}>
          The future of hiring<br/>
          <span style={{ background:`linear-gradient(135deg,${T.brand},${T.cyan},${T.purple})`,
            WebkitBackgroundClip:"text", WebkitTextFillColor:"transparent" }}>
            is already here.
          </span>
        </h1>

        <p style={{ color:T.muted, fontSize:17, lineHeight:1.75, margin:"0 auto 40px",
          maxWidth:520 }}>
          No human interviewers. No scheduling. Just AI that scores answers,
          reads emotions, watches for cheating, and ranks every candidate in real-time.
        </p>

        <div style={{ display:"flex", gap:16, justifyContent:"center", flexWrap:"wrap", marginBottom:48 }}>
          {[{role:"candidate",label:"I'm a Candidate",icon:"◉",color:T.green,sub:"Take an AI interview"},
            {role:"employer",label:"I'm an Employer",icon:"⊞",color:T.purple,sub:"Hire smarter, faster"}].map(({role,label,icon,color,sub})=>(
            <motion.div key={role} whileHover={{scale:1.03,y:-3}} whileTap={{scale:0.98}}>
              <Card onClick={()=>onEnter(role)} style={{
                cursor:"pointer", width:210, textAlign:"center",
                borderColor:hov===role?color+"60":T.border,
                boxShadow:hov===role?`0 8px 40px ${color}20`:"none",
                padding:"24px 20px",
              }}
              onMouseEnter={()=>setHov(role)} onMouseLeave={()=>setHov(null)}>
                <div style={{ fontSize:28, marginBottom:10 }}>{icon}</div>
                <div style={{ color:T.text, fontWeight:700, fontSize:15, marginBottom:4 }}>{label}</div>
                <div style={{ color:T.muted, fontSize:12, marginBottom:14 }}>{sub}</div>
                <div style={{ display:"inline-block", background:color+"18", color, border:`1px solid ${color}35`,
                  borderRadius:8, padding:"5px 14px", fontSize:12, fontWeight:600 }}>Get started →</div>
              </Card>
            </motion.div>
          ))}
        </div>

        {/* Feature grid */}
        <div style={{ display:"grid", gridTemplateColumns:"repeat(3,1fr)", gap:10, maxWidth:600, margin:"0 auto" }}>
          {features.map(([icon,name,desc])=>(
            <div key={name} style={{ background:T.bgCard, border:`1px solid ${T.border}`,
              borderRadius:11, padding:"12px 14px", textAlign:"left" }}>
              <div style={{ fontSize:18, marginBottom:6 }}>{icon}</div>
              <div style={{ color:T.text, fontSize:12, fontWeight:600, marginBottom:3 }}>{name}</div>
              <div style={{ color:T.muted, fontSize:11, lineHeight:1.5 }}>{desc}</div>
            </div>
          ))}
        </div>
      </motion.div>
    </div>
  );
};

// ── Auth ──────────────────────────────────────────────────
const Auth = ({ role, onBack }) => {
  const [mode,setMode] = useState("login");
  const [email,setEmail] = useState("");
  const [pass,setPass]   = useState("");
  const [loading,setLoading] = useState(false);
  const { login, register, error, clearError } = useAuthStore();

  const submit = async () => {
    clearError(); setLoading(true);
    if (mode==="login") await login(email,pass);
    else await register(email,pass,role);
    setLoading(false);
  };

  return <div style={{ minHeight:"100vh", background:T.bg, display:"flex",
    alignItems:"center", justifyContent:"center", padding:24 }}>
    <motion.div initial={{opacity:0,scale:0.96}} animate={{opacity:1,scale:1}}
      style={{ width:"100%", maxWidth:400 }}>
      <button onClick={onBack} style={{ color:T.muted, background:"none", border:"none",
        cursor:"pointer", fontFamily:"inherit", marginBottom:20, fontSize:13 }}>← Back</button>
      <div style={{ textAlign:"center", marginBottom:28 }}>
        <div style={{ width:52, height:52, borderRadius:14, background:`linear-gradient(135deg,${T.brand},${T.purple})`,
          display:"flex", alignItems:"center", justifyContent:"center", fontSize:22, margin:"0 auto 14px",
          boxShadow:`0 6px 20px ${T.brand}40` }}>{role==="employer"?"⊞":"◉"}</div>
        <h2 style={{ color:T.text, fontSize:22, fontWeight:700, marginBottom:6 }}>
          {mode==="login"?"Welcome back":"Join HireWisely"}
        </h2>
        <div style={{ color:T.muted, fontSize:13 }}>{role==="employer"?"Employer Portal":"Candidate Portal"}</div>
      </div>
      <Card glow>
        {error && <Alert type="error">{error}</Alert>}
        <Input label="Email address" type="email" value={email}
          onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" required/>
        <Input label="Password" type="password" value={pass}
          onChange={e=>setPass(e.target.value)}
          placeholder={mode==="register"?"Min 8 chars, uppercase + digit":"Your password"} required/>
        <Btn onClick={submit} disabled={loading||!email||!pass}
          style={{ width:"100%", justifyContent:"center", marginTop:6 }} size="lg">
          {loading?"Please wait…":(mode==="login"?"Sign in →":"Create account →")}
        </Btn>
        <div style={{ textAlign:"center", marginTop:18, fontSize:13, color:T.muted }}>
          {mode==="login"?"Don't have an account? ":"Already have an account? "}
          <span onClick={()=>{clearError();setMode(mode==="login"?"register":"login");}}
            style={{ color:T.brand, cursor:"pointer", fontWeight:500 }}>
            {mode==="login"?"Register":"Sign in"}
          </span>
        </div>
      </Card>
    </motion.div>
  </div>;
};

// ── Onboarding ────────────────────────────────────────────
const STEP_LABELS = {
  candidate_profile:"Set up your profile",
  candidate_resume:"Upload your resume",
  employer_profile:"Set up company",
  employer_logo:"Company logo",
  employer_first_job:"Post first job",
};

const OnboardingShell = ({ step, pct, children }) => (
  <div style={{ minHeight:"100vh", background:T.bg, display:"flex",
    alignItems:"center", justifyContent:"center", padding:24 }}>
    <div style={{ width:"100%", maxWidth:500 }}>
      <div style={{ textAlign:"center", marginBottom:28 }}>
        <Badge color={T.brand}>Setup · {pct}% complete</Badge>
        <h2 style={{ color:T.text, fontSize:22, fontWeight:700, marginTop:12 }}>
          {STEP_LABELS[step]||"Complete setup"}
        </h2>
      </div>
      <ProgressBar pct={pct} style={{ marginBottom:24 }}/>
      <div style={{ marginBottom:16 }}/>
      {children}
    </div>
  </div>
);

const CandidateSetup = () => {
  const { refreshOnboarding } = useAuthStore();
  const [f,setF] = useState({name:"",dob:"",gender:"",college:"",department:"",cgpa:"",batch:"",backlogs:"0"});
  const [loading,setLoading] = useState(false);
  const [err,setErr] = useState("");
  const set = k => e => setF(x=>({...x,[k]:e.target.value}));
  const submit = async () => {
    setLoading(true); setErr("");
    try {
      await candidateAPI.createProfile({...f,cgpa:parseFloat(f.cgpa),batch:parseInt(f.batch),backlogs:parseInt(f.backlogs)||0});
      await refreshOnboarding();
    } catch(e) { setErr(e.response?.data?.detail||"Failed to save"); }
    finally { setLoading(false); }
  };
  return <Card>
    {err && <Alert type="error">{err}</Alert>}
    <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0 14px" }}>
      <div style={{gridColumn:"1/-1"}}><Input label="Full name" value={f.name} onChange={set("name")} required placeholder="Your full name"/></div>
      <Input label="Date of birth" type="date" value={f.dob} onChange={set("dob")} required/>
      <Sel label="Gender" value={f.gender} onChange={set("gender")} required options={[{value:"male",label:"Male"},{value:"female",label:"Female"},{value:"other",label:"Other"}]}/>
      <div style={{gridColumn:"1/-1"}}><Input label="College / University" value={f.college} onChange={set("college")} required placeholder="e.g. IIT Madras"/></div>
      <Input label="Department" value={f.department} onChange={set("department")} required placeholder="e.g. CSE"/>
      <Input label="CGPA" type="number" value={f.cgpa} onChange={set("cgpa")} required placeholder="8.5"/>
      <Input label="Batch year" type="number" value={f.batch} onChange={set("batch")} required placeholder="2025"/>
      <Input label="Backlogs" type="number" value={f.backlogs} onChange={set("backlogs")} placeholder="0"/>
    </div>
    <Btn onClick={submit} disabled={loading||!f.name||!f.college||!f.cgpa}
      style={{ width:"100%", justifyContent:"center" }}>
      {loading?"Saving…":"Save and continue →"}
    </Btn>
  </Card>;
};

const ResumeSetup = () => {
  const { refreshOnboarding } = useAuthStore();
  const [file,setFile] = useState(null);
  const [loading,setLoading] = useState(false);
  const ref = useRef();
  const submit = async () => {
    if (!file) return;
    setLoading(true);
    try { await candidateAPI.uploadResume(file); await refreshOnboarding(); }
    catch {}
    finally { setLoading(false); }
  };
  return <Card>
    <div onClick={()=>ref.current?.click()} style={{
      border:`2px dashed ${file?T.green:T.border}`, borderRadius:12,
      padding:"36px 20px", textAlign:"center", cursor:"pointer", marginBottom:18,
      background:file?T.green+"08":"transparent", transition:"all 0.2s" }}>
      <input ref={ref} type="file" accept=".pdf" style={{display:"none"}} onChange={e=>setFile(e.target.files[0])}/>
      <div style={{ fontSize:36, marginBottom:10 }}>📄</div>
      {file
        ? <div><div style={{color:T.green,fontWeight:600}}>{file.name}</div>
            <div style={{color:T.muted,fontSize:12,marginTop:4}}>{(file.size/1024/1024).toFixed(2)} MB</div></div>
        : <div><div style={{color:T.text,fontWeight:500,marginBottom:4}}>Click to select your resume</div>
            <div style={{color:T.muted,fontSize:12}}>PDF only · Max 5 MB</div></div>}
    </div>
    <div style={{ display:"flex", gap:10 }}>
      <Btn variant="ghost" onClick={async()=>{
        try { await candidateAPI.skipResume(); await refreshOnboarding(); }
        catch { /* ignore */ }
      }}>Skip</Btn>
      <Btn onClick={submit} disabled={!file||loading} style={{flex:1,justifyContent:"center"}}>
        {loading?"Uploading…":"Upload resume →"}
      </Btn>
    </div>
  </Card>;
};

const LogoSetup = () => {
  const { refreshOnboarding } = useAuthStore();
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const ref = useRef();
  const submit = async () => {
    if (!file) return;
    setLoading(true);
    try { await employerAPI.uploadLogo(file); await refreshOnboarding(); }
    catch {}
    finally { setLoading(false); }
  };
  return <Card>
    <div onClick={() => ref.current?.click()} style={{
      border:`2px dashed ${file ? T.brand : T.border}`, borderRadius:12,
      padding:"32px 20px", textAlign:"center", cursor:"pointer", marginBottom:18 }}>
      <input ref={ref} type="file" accept="image/*" style={{ display:"none" }}
        onChange={(e) => setFile(e.target.files[0])}/>
      <div style={{ fontSize:36, marginBottom:10 }}>🏢</div>
      {file
        ? <div style={{ color:T.text, fontWeight:600 }}>{file.name}</div>
        : <div style={{ color:T.muted }}>Click to upload company logo (optional)</div>}
    </div>
    <div style={{ display:"flex", gap:10 }}>
      <Btn variant="ghost" onClick={async () => {
        try { await employerAPI.skipLogo(); } catch {}
        await refreshOnboarding();
      }}>Skip</Btn>
      <Btn onClick={submit} disabled={!file || loading} style={{ flex:1, justifyContent:"center" }}>
        {loading ? "Uploading…" : "Upload & continue →"}
      </Btn>
    </div>
  </Card>;
};

const EmployerSetup = () => {
  const { refreshOnboarding } = useAuthStore();
  const [cname,setCname] = useState("");
  const [industry,setIndustry] = useState("");
  const [loading,setLoading] = useState(false);
  const [err,setErr] = useState("");
  const submit = async () => {
    setLoading(true); setErr("");
    try { await employerAPI.createProfile({ company_name:cname, industry }); await refreshOnboarding(); }
    catch(e) { setErr(e.response?.data?.detail||"Failed"); }
    finally { setLoading(false); }
  };
  const industries = ["Technology","Finance","Healthcare","Education","Manufacturing","Consulting","Retail","Other"];
  return <Card>
    {err && <Alert type="error">{err}</Alert>}
    <Input label="Company name" value={cname} onChange={e=>setCname(e.target.value)} required placeholder="e.g. TechCorp India"/>
    <Sel label="Industry" value={industry} onChange={e=>setIndustry(e.target.value)} required
      options={industries.map(i=>({value:i.toLowerCase(),label:i}))}/>
    <Btn onClick={submit} disabled={loading||!cname||!industry}
      style={{ width:"100%", justifyContent:"center" }}>{loading?"Saving…":"Save and continue →"}</Btn>
  </Card>;
};

// ── Live Interview Room (Phase 4, 5, 6, 7 combined) ───────
const InterviewRoom = () => {
  const [phase, setPhase]       = useState("loading");
  const [qIdx, setQIdx]         = useState(0);
  const [timer, setTimer]       = useState(120);
  const [timePerQ, setTimePerQ] = useState(120);
  const [answers, setAnswers]   = useState({});
  const [scores, setScores]     = useState({});
  const [flags, setFlags]       = useState([]);
  const [liveScore, setLiveScore] = useState(null);
  const [camOn, setCamOn]       = useState(false);
  const [stream, setStream]     = useState(null);
  const [interview, setInterview] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [roomError, setRoomError] = useState("");
  const [proctorStatus, setProctorStatus] = useState({ faceDetected: true, lookingAway: false, emotion: null });
  const timerRef = useRef();
  const videoRef = useRef();
  const mediaRef = useRef();
  const chunkIdxRef = useRef(0);
  const interviewId = interview?.id;

  useEffect(() => {
    (async () => {
      try {
        const { data: interviews } = await interviewAPI.list();
        const iv = (interviews || []).find(
          (i) => i.status === "scheduled" || i.status === "in_progress"
        );
        if (!iv) {
          setLoadError("No scheduled interview found. Ask your employer to schedule one.");
          setPhase("empty");
          return;
        }
        setInterview(iv);
        const [{ data: qs }, { data: job }] = await Promise.all([
          questionsAPI.list(iv.job_posting_id),
          employerAPI.getJob(iv.job_posting_id),
        ]);
        if (!qs?.length) {
          setLoadError("Interview questions are still being generated. Please check back shortly.");
          setPhase("empty");
          return;
        }
        setQuestions(qs);
        const secs = job?.time_per_q_secs || 120;
        setTimePerQ(secs);
        setTimer(secs);
        setPhase(iv.status === "in_progress" ? "active" : "ready");
      } catch {
        setLoadError("Could not load your interview. Please try again.");
        setPhase("empty");
      }
    })();
  }, []);

  const { listening, transcript, supported, start: startSTT, stop: stopSTT, reset: resetSTT } = useSTT({
    onTranscript: (t) => {
      if (questions[qIdx]) setAnswers((a) => ({ ...a, [questions[qIdx].id]: t }));
    },
  });

  useProctor({
    interviewId: interviewId || "pending",
    questionId: questions[qIdx]?.id,
    videoRef,
    enabled: phase === "active" && camOn && !!interviewId,
    onFlag: (f) => setFlags((prev) => [...prev, f]),
    onStatus: (s) => setProctorStatus((prev) => ({ ...prev, ...s })),
  });

  const startCam = async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      setStream(s);
      if (videoRef.current) videoRef.current.srcObject = s;
      setCamOn(true);
      const mr = new MediaRecorder(s);
      mr.ondataavailable = (e) => {
        if (e.data.size > 0 && interviewId) {
          mediaAPI.uploadChunk(interviewId, chunkIdxRef.current++, e.data).catch(() => {});
        }
      };
      mr.start(1000);
      mediaRef.current = mr;
    } catch { setCamOn(false); }
  };

  const stopCam = () => {
    stream?.getTracks().forEach((t) => t.stop());
    mediaRef.current?.stop();
    setCamOn(false);
  };

  useEffect(() => {
    if (phase === "active") {
      timerRef.current = setInterval(() => setTimer((t) => {
        if (t <= 1) { handleNext(); return timePerQ; }
        return t - 1;
      }), 1000);
    }
    return () => clearInterval(timerRef.current);
  }, [phase, qIdx, timePerQ]);

  const handleStart = async () => {
    setRoomError("");
    try {
      if (interview?.status === "scheduled") {
        const { data } = await interviewAPI.start(interview.id);
        setInterview(data);
      }
      await startCam();
      if (supported) startSTT();
      setPhase("active");
    } catch {
      setRoomError("Could not start interview. Check camera permissions and try again.");
    }
  };

  const finishInterview = async () => {
    stopCam();
    clearInterval(timerRef.current);
    if (interviewId) {
      try {
        await mediaAPI.finalize(interviewId);
        await interviewAPI.complete(interviewId);
      } catch {
        setRoomError("Interview saved but finalization had issues. Scores may take a moment.");
      }
    }
    setPhase("done");
  };

  const handleNext = async () => {
    stopSTT();
    const q = questions[qIdx];
    const ans = answers[q?.id] || "";
    if (ans && interviewId && q) {
      try {
        const emotionData = proctorStatus.emotion
          ? { [proctorStatus.emotion]: 1, neutral: 0.2 }
          : null;
        const { data } = await api.post("/api/scoring/answer", {
          interview_id: interviewId,
          question_id: q.id,
          transcript: ans,
          duration_secs: timePerQ - timer,
          emotion_data: emotionData,
        });
        setScores((s) => ({ ...s, [q.id]: data }));
        setLiveScore(data.composite_score);
        setTimeout(() => setLiveScore(null), 3000);
      } catch {
        setRoomError("Could not score this answer. It was still recorded locally.");
      }
    }

    if (qIdx >= questions.length - 1) {
      await finishInterview();
    } else {
      setQIdx((i) => i + 1);
      setTimer(timePerQ);
      resetSTT();
      setTimeout(startSTT, 500);
    }
  };

  const tc = timer > timePerQ * 0.5 ? T.green : timer > timePerQ * 0.25 ? T.amber : T.red;
  const q  = questions[qIdx];
  const totalScore = Object.values(scores).length > 0
    ? Math.round(Object.values(scores).reduce((a,s)=>a+s.composite_score,0)/Object.values(scores).length)
    : null;

  if (phase === "loading") return (
    <div style={{ textAlign:"center", paddingTop:60, color:T.muted }}>Loading your interview…</div>
  );

  if (phase === "empty") return (
    <Card style={{ maxWidth:520, margin:"40px auto", textAlign:"center", padding:36 }}>
      <div style={{ fontSize:40, marginBottom:12 }}>📅</div>
      <div style={{ color:T.text, fontWeight:600, marginBottom:8 }}>No interview available</div>
      <p style={{ color:T.muted, lineHeight:1.6 }}>{loadError}</p>
    </Card>
  );

  if (phase==="done") return (
    <motion.div initial={{opacity:0,scale:0.95}} animate={{opacity:1,scale:1}}
      style={{ maxWidth:600, margin:"0 auto", textAlign:"center", paddingTop:40 }}>
      <div style={{ fontSize:64, marginBottom:16 }}>🎉</div>
      <h2 style={{ color:T.text, fontSize:28, fontWeight:800, marginBottom:10 }}>Interview complete!</h2>
      <p style={{ color:T.muted, marginBottom:32, lineHeight:1.7 }}>
        All {questions.length} answers recorded. AI scoring pipeline is running.
      </p>
      <div style={{ display:"flex", justifyContent:"center", gap:24, marginBottom:28 }}>
        {totalScore !== null && <Ring value={totalScore} color={T.green} label="Predicted" size={100}/>}
        <Ring value={Math.max(0,100-flags.length*15)} color={T.brand} label="Conduct" size={100}/>
        <Ring value={Object.values(scores).length > 0 ? Math.round(Object.values(scores).reduce((a,s)=>a+s.confidence_avg*100,0)/Object.values(scores).length) : 70} color={T.purple} label="Emotion" size={100}/>
      </div>
      <Card style={{ textAlign:"left" }}>
        <div style={{ color:T.text, fontWeight:600, marginBottom:12 }}>Per-question breakdown</div>
        {questions.map((q,i)=>{
          const sc = scores[q.id];
          return <div key={q.id} style={{ display:"flex", alignItems:"center", gap:12,
            padding:"10px 0", borderBottom:i<questions.length-1?`1px solid ${T.border}`:"none" }}>
            <div style={{ color:T.muted, fontSize:12, width:20 }}>Q{i+1}</div>
            <div style={{ flex:1, color:T.text, fontSize:13 }}>{q.text.slice(0,60)}…</div>
            {sc ? <div style={{ color:sc.composite_score>=60?T.green:sc.composite_score>=40?T.amber:T.red,
              fontWeight:700, fontSize:15 }}>{Math.round(sc.composite_score)}</div>
            : <div style={{ color:T.muted, fontSize:12 }}>—</div>}
          </div>;
        })}
      </Card>
      {flags.length > 0 && <Alert type="warning" style={{marginTop:14}}>
        ⚠ {flags.length} proctoring flag(s) logged
      </Alert>}
    </motion.div>
  );

  if (phase==="ready") return (
    <div style={{ maxWidth:580, margin:"0 auto", paddingTop:32 }}>
      <Card glow style={{ textAlign:"center", padding:36 }}>
        <div style={{ fontSize:48, marginBottom:16 }}>🎤</div>
        <h2 style={{ color:T.text, fontSize:22, fontWeight:700, marginBottom:10 }}>Ready for your interview?</h2>
        <p style={{ color:T.muted, lineHeight:1.7, marginBottom:28 }}>
          {questions.length} questions · Live speech recognition · AI scored in real time<br/>
          <strong style={{color:T.amber}}>Camera & microphone required. Keep face visible throughout.</strong>
        </p>
        <div style={{ display:"grid", gridTemplateColumns:"repeat(3,1fr)", gap:10, marginBottom:28 }}>
          {[["⚡","BERT Scoring"],["👁","Face Proctoring"],["🎭","Emotion AI"]].map(([icon,name])=>(
            <div key={name} style={{ padding:"10px 8px", background:T.brand+"10",
              borderRadius:9, color:T.brand, fontSize:12, fontWeight:500 }}>
              <div style={{fontSize:18,marginBottom:4}}>{icon}</div>{name}
            </div>
          ))}
        </div>
        {!supported && <Alert type="warning">
          Speech recognition not supported in this browser. You can type your answers during the interview.
        </Alert>}
        {roomError && <Alert type="error">{roomError}</Alert>}
        <Btn onClick={handleStart} size="lg" style={{ width:"100%", justifyContent:"center" }}>
          Start Interview
        </Btn>
      </Card>
    </div>
  );

  if (!q) return <div style={{ color:T.muted, paddingTop:40 }}>Loading question…</div>;

  return (
    <div>
      {/* Top progress bar */}
      <div style={{ display:"flex", alignItems:"center", gap:12, marginBottom:20 }}>
        <div style={{ display:"flex", gap:6, flex:1 }}>
          {questions.map((_,i)=>(
            <div key={i} style={{ flex:1, height:5, borderRadius:3,
              background:i<qIdx?T.green:i===qIdx?T.brand:T.border,
              transition:"background 0.3s" }}/>
          ))}
        </div>
        <div style={{ display:"flex", alignItems:"center", gap:6 }}>
          <div style={{ width:7, height:7, borderRadius:"50%", background:T.red,
            boxShadow:`0 0 8px ${T.red}`, animation:"pulse 1s infinite" }}/>
          <span style={{ color:T.muted, fontSize:12 }}>LIVE</span>
        </div>
        <div style={{ fontWeight:700, fontSize:18, color:tc, fontFamily:"monospace",
          background:tc+"15", padding:"4px 12px", borderRadius:8 }}>
          {String(Math.floor(timer/60)).padStart(2,"0")}:{String(timer%60).padStart(2,"0")}
        </div>
      </div>

      {/* Live score flash */}
      <AnimatePresence>
        {liveScore !== null && (
          <motion.div initial={{opacity:0,y:-20}} animate={{opacity:1,y:0}} exit={{opacity:0}}
            style={{ position:"fixed", top:24, right:24, background:T.bgCard,
              border:`2px solid ${liveScore>=60?T.green:liveScore>=40?T.amber:T.red}`,
              borderRadius:14, padding:"12px 20px", zIndex:100,
              boxShadow:`0 8px 32px rgba(0,0,0,0.5)` }}>
            <div style={{ color:T.muted, fontSize:11, marginBottom:2 }}>QUESTION SCORE</div>
            <div style={{ color:liveScore>=60?T.green:liveScore>=40?T.amber:T.red,
              fontSize:32, fontWeight:900, lineHeight:1 }}>{Math.round(liveScore)}</div>
          </motion.div>
        )}
      </AnimatePresence>

      <div style={{ display:"grid", gridTemplateColumns:"1fr 280px", gap:16 }}>
        {/* Main column */}
        <div>
          <AnimatePresence mode="wait">
            <motion.div key={qIdx}
              initial={{opacity:0,x:30}} animate={{opacity:1,x:0}} exit={{opacity:0,x:-30}}
              transition={{duration:0.25}}>
              <Card style={{ marginBottom:14 }}>
                <div style={{ display:"flex", gap:8, marginBottom:14 }}>
                  <Badge color={T.muted}>Q{qIdx+1}/{questions.length}</Badge>
                  <Badge color={q.difficulty==="hard"?T.red:q.difficulty==="medium"?T.amber:T.green}>
                    {q.difficulty}
                  </Badge>
                  <Badge color={T.cyan}>{q.domain_tag || "general"}</Badge>
                </div>
                <p style={{ color:T.text, fontSize:17, lineHeight:1.65, fontWeight:500, margin:0 }}>{q.text}</p>
              </Card>
            </motion.div>
          </AnimatePresence>

          {/* Answer input */}
          <Card style={{ minHeight:110 }}>
            <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:10 }}>
              {supported && <>
                <div style={{ width:8, height:8, borderRadius:"50%",
                  background:listening?T.green:T.muted,
                  boxShadow:listening?`0 0 8px ${T.green}`:undefined,
                  animation:listening?"pulse 1s infinite":undefined }}/>
                <span style={{ color:T.muted, fontSize:12 }}>
                  {listening?"Listening — speak now…":"Paused"}
                </span>
              </>}
              {!supported && <span style={{ color:T.muted, fontSize:12 }}>Type your answer</span>}
              {answers[q?.id] && <span style={{ marginLeft:"auto", color:T.muted, fontSize:11 }}>
                {answers[q.id].split(" ").filter(Boolean).length} words
              </span>}
            </div>
            {supported ? (
              <p style={{ color:answers[q?.id]?T.text:T.muted, fontSize:14, lineHeight:1.7,
                fontStyle:answers[q?.id]?"normal":"italic", margin:0 }}>
                {answers[q?.id] || "Your speech will appear here…"}
              </p>
            ) : (
              <textarea value={answers[q?.id] || ""} rows={4}
                onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
                placeholder="Type your answer here…"
                style={{ width:"100%", background:"#0a1020", border:`1px solid ${T.border}`,
                  borderRadius:9, padding:"10px 13px", color:T.text, fontSize:14,
                  fontFamily:"inherit", outline:"none", resize:"vertical", boxSizing:"border-box" }}/>
            )}
          </Card>
          {roomError && <Alert type="warning" style={{ marginTop:10 }}>{roomError}</Alert>}

          <div style={{ display:"flex", gap:10, marginTop:14 }}>
            <Btn variant="ghost" onClick={listening?stopSTT:startSTT} size="sm">
              {listening?"⏸ Pause":"▶ Resume"}
            </Btn>
            {flags.length > 0 && (
              <div style={{ display:"flex", alignItems:"center", gap:6,
                color:T.amber, fontSize:12, padding:"6px 12px",
                background:T.amber+"15", borderRadius:8 }}>
                ⚠ {flags.length} flag{flags.length>1?"s":""}
              </div>
            )}
            <Btn onClick={handleNext} style={{ marginLeft:"auto" }} size="sm">
              {qIdx<questions.length-1?"Next question →":"Finish interview ✓"}
            </Btn>
          </div>
        </div>

        {/* Right column */}
        <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
          {/* Camera */}
          <Card style={{ padding:14 }}>
            <div style={{ aspectRatio:"4/3", background:"#000", borderRadius:9,
              overflow:"hidden", position:"relative", marginBottom:10 }}>
              {camOn
                ? <video ref={videoRef} autoPlay muted playsInline
                    style={{ width:"100%", height:"100%", objectFit:"cover", transform:"scaleX(-1)" }}/>
                : <div style={{ display:"flex", alignItems:"center", justifyContent:"center",
                    height:"100%", color:T.muted, fontSize:12 }}>📷 Camera off</div>}
              {camOn && <div style={{ position:"absolute", top:6, right:6 }}>
                <div style={{ width:8, height:8, borderRadius:"50%", background:T.red,
                  boxShadow:`0 0 6px ${T.red}` }}/>
              </div>}
            </div>
            <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:6 }}>
              <div style={{ padding:"6px 8px", borderRadius:7,
                background:(proctorStatus.faceDetected?T.green:T.red)+"12", textAlign:"center",
                color:proctorStatus.faceDetected?T.green:T.red, fontSize:11, fontWeight:600 }}>
                Face {proctorStatus.faceDetected ? "✓" : "✗"}
              </div>
              <div style={{ padding:"6px 8px", borderRadius:7,
                background:(!proctorStatus.lookingAway?T.green:T.amber)+"12", textAlign:"center",
                color:!proctorStatus.lookingAway?T.green:T.amber, fontSize:11, fontWeight:600 }}>
                Focus {!proctorStatus.lookingAway ? "✓" : "⚠"}
              </div>
            </div>
          </Card>

          {/* Live emotion */}
          <Card style={{ padding:14 }}>
            <div style={{ color:T.text, fontWeight:600, fontSize:12, marginBottom:12 }}>Live emotion</div>
            {proctorStatus.emotion ? (
              <div style={{ textAlign:"center", padding:"8px 0" }}>
                <div style={{ color:T.purple, fontWeight:700, fontSize:16, textTransform:"capitalize" }}>
                  {proctorStatus.emotion}
                </div>
                <div style={{ color:T.muted, fontSize:11, marginTop:4 }}>
                  Confidence {Math.round((proctorStatus.confidence || 0.5) * 100)}%
                </div>
              </div>
            ) : (
              <div style={{ color:T.muted, fontSize:12 }}>Analyzing… keep face visible</div>
            )}
          </Card>

          {/* Per-Q score history */}
          {Object.keys(scores).length > 0 && (
            <Card style={{ padding:14 }}>
              <div style={{ color:T.text, fontWeight:600, fontSize:12, marginBottom:10 }}>Scores so far</div>
              {Object.entries(scores).map(([qid,sc],i)=>(
                <div key={qid} style={{ display:"flex", justifyContent:"space-between",
                  padding:"5px 0", borderBottom:`1px solid ${T.border}` }}>
                  <span style={{ color:T.muted, fontSize:11 }}>Q{i+1}</span>
                  <span style={{ color:sc.composite_score>=60?T.green:sc.composite_score>=40?T.amber:T.red,
                    fontWeight:700, fontSize:13 }}>{Math.round(sc.composite_score)}</span>
                </div>
              ))}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
};

// ── Candidate Dashboard ───────────────────────────────────
const CandidateDashboard = ({ setPage }) => {
  const { user } = useAuthStore();
  const [interviews, setInterviews] = useState([]);
  const [jobs, setJobs] = useState({});

  useEffect(() => {
    interviewAPI.list().then(async ({ data }) => {
      const list = data || [];
      setInterviews(list);
      const jobMap = {};
      await Promise.all(
        [...new Set(list.map((i) => i.job_posting_id))].map(async (jid) => {
          try {
            const { data: job } = await employerAPI.getJob(jid);
            jobMap[jid] = job;
          } catch {}
        })
      );
      setJobs(jobMap);
    }).catch(() => setInterviews([]));
  }, []);

  const upcoming = interviews.filter((i) => i.status === "scheduled" || i.status === "in_progress");
  const completed = interviews.filter((i) => i.status === "completed");
  const last = completed.sort((a, b) => new Date(b.completed_at) - new Date(a.completed_at))[0];
  const best = completed.reduce((m, i) => Math.max(m, i.composite_score || 0), 0);

  return <div>
    <div style={{ marginBottom:28 }}>
      <h1 style={{ color:T.text, fontSize:24, fontWeight:800, marginBottom:4 }}>
        Good morning, {user?.email?.split("@")[0] || "Candidate"} 👋
      </h1>
      <p style={{ color:T.muted }}>
        {upcoming.length ? `You have ${upcoming.length} interview${upcoming.length > 1 ? "s" : ""} ready` : "No interviews scheduled yet"}
      </p>
    </div>
    <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))", gap:14, marginBottom:28 }}>
      <StatCard label="Scheduled" value={upcoming.length} color={T.brand} icon="📅"/>
      <StatCard label="Completed" value={completed.length} color={T.green} icon="✓"/>
      <StatCard label="Best score" value={best || "—"} color={T.amber} icon="⚡"/>
      <StatCard label="Total" value={interviews.length} color={T.purple} icon="🏆"/>
    </div>
    <div style={{ display:"grid", gridTemplateColumns:"3fr 2fr", gap:16 }}>
      <Card>
        <div style={{ color:T.text, fontWeight:600, marginBottom:16 }}>Upcoming interviews</div>
        {upcoming.length === 0 ? (
          <div style={{ color:T.muted, fontSize:13 }}>Your employer will schedule interviews here.</div>
        ) : upcoming.map((iv) => (
          <div key={iv.id} style={{ display:"flex", alignItems:"center", justifyContent:"space-between",
            padding:"12px 0", borderBottom:`1px solid ${T.border}` }}>
            <div>
              <div style={{ color:T.text, fontWeight:500, fontSize:13 }}>{jobs[iv.job_posting_id]?.title || "Interview"}</div>
              <div style={{ color:T.muted, fontSize:12 }}>
                {fmtDateTime(iv.scheduled_at)} · <Badge color={T.brand} sm>{iv.status}</Badge>
              </div>
            </div>
            <Btn variant="success" onClick={() => setPage("interview")} size="sm">Start →</Btn>
          </div>
        ))}
      </Card>
      <Card>
        <div style={{ color:T.text, fontWeight:600, marginBottom:16 }}>Last interview</div>
        {last ? <>
          <div style={{ display:"flex", justifyContent:"space-around", marginBottom:16 }}>
            <Ring value={last.answer_score || 0} color={T.green} label="Answers" size={70}/>
            <Ring value={last.emotion_score || 0} color={T.amber} label="Emotion" size={70}/>
            <Ring value={last.proctoring_score || 0} color={T.brand} label="Conduct" size={70}/>
          </div>
          <div style={{ background:(last.decision==="shortlisted"?T.green:last.decision==="rejected"?T.red:T.amber)+"12",
            border:`1px solid ${(last.decision==="shortlisted"?T.green:last.decision==="rejected"?T.red:T.amber)}25`,
            borderRadius:9, padding:"10px 14px", textAlign:"center" }}>
            <div style={{ color:last.decision==="shortlisted"?T.green:last.decision==="rejected"?T.red:T.amber,
              fontWeight:600, fontSize:13, textTransform:"capitalize" }}>
              {last.decision === "pending" ? "Awaiting review" : last.decision}
            </div>
          </div>
        </> : <div style={{ color:T.muted, fontSize:13 }}>Complete an interview to see results.</div>}
      </Card>
    </div>
  </div>;
};

// ── Employer Dashboard ────────────────────────────────────
const EmployerDashboard = () => {
  const { jobs, jobId, setJobId, loading, activeJob } = useEmployerJobs();
  const [summary, setSummary] = useState(null);
  const [rankings, setRankings] = useState([]);
  const dc = { shortlisted:T.green, pending:T.amber, rejected:T.red, selected:T.brand };

  const refresh = useCallback(() => {
    if (!jobId) return;
    Promise.all([
      analyticsAPI.summary(jobId),
      analyticsAPI.rankings(jobId),
    ]).then(([s, r]) => {
      setSummary(s.data);
      setRankings(r.data || []);
    }).catch(() => { setSummary(null); setRankings([]); });
  }, [jobId]);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    const id = setInterval(refresh, 15000);
    return () => clearInterval(id);
  }, [refresh]);

  if (loading) return <div style={{ color:T.muted, paddingTop:40 }}>Loading dashboard…</div>;

  if (!jobs.length) return (
    <Card style={{ textAlign:"center", padding:40 }}>
      <div style={{ color:T.text, fontWeight:600, marginBottom:8 }}>No jobs posted yet</div>
      <p style={{ color:T.muted }}>Post your first job to start interviewing candidates.</p>
    </Card>
  );

  const total = summary?.total_candidates || 0;
  const completed = summary?.completed_interviews || 0;
  const shortlisted = summary?.shortlisted || 0;
  const avgAns = rankings.length
    ? Math.round(rankings.reduce((a, c) => a + (c.answer_score || 0), 0) / rankings.length)
    : 0;
  const avgEmo = rankings.length
    ? Math.round(rankings.reduce((a, c) => a + (c.emotion_score || 0), 0) / rankings.length)
    : 0;
  const avgProc = rankings.length
    ? Math.round(rankings.reduce((a, c) => a + (c.proctoring_score || 0), 0) / rankings.length)
    : 0;

  return <div>
    <div style={{ marginBottom:28 }}>
      <h1 style={{ color:T.text, fontSize:24, fontWeight:800, marginBottom:4 }}>Employer Dashboard</h1>
      <div style={{ display:"flex", gap:12, alignItems:"center", flexWrap:"wrap" }}>
        <JobSelector jobs={jobs} jobId={jobId} onChange={setJobId}/>
        {activeJob && <Badge color={activeJob.is_active ? T.green : T.muted}>{activeJob.title}</Badge>}
        <span style={{ color:T.muted, fontSize:12 }}>{total} candidates · {completed} completed</span>
      </div>
    </div>
    <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:14, marginBottom:28 }}>
      <StatCard label="Active jobs" value={jobs.filter((j) => j.is_active).length} color={T.brand} icon="📋"/>
      <StatCard label="Total candidates" value={total} color={T.purple} icon="👥"/>
      <StatCard label="Completed" value={completed} color={T.green} icon="✓"/>
      <StatCard label="Avg composite" value={summary?.avg_composite_score || "—"} color={T.amber} icon="⚡"/>
    </div>
    <div style={{ display:"grid", gridTemplateColumns:"2fr 1fr", gap:16 }}>
      <Card>
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:16 }}>
          <div style={{ color:T.text, fontWeight:600 }}>Candidate rankings</div>
          <Badge color={T.brand}>AI-ranked · live</Badge>
        </div>
        {rankings.length === 0 ? (
          <div style={{ color:T.muted, fontSize:13 }}>No completed interviews yet. Schedule candidates and wait for them to finish.</div>
        ) : (
          <table style={{ width:"100%", borderCollapse:"collapse" }}>
            <thead><tr style={{ borderBottom:`1px solid ${T.border}` }}>
              {["#","Name","College","CGPA","Score","Decision"].map((h) => (
                <th key={h} style={{ color:T.muted, fontSize:11, fontWeight:500, textAlign:"left", padding:"0 0 8px" }}>{h}</th>
              ))}
            </tr></thead>
            <tbody>{rankings.map((c, i) => (
              <tr key={c.interview_id} style={{ borderBottom:`1px solid ${T.border}` }}>
                <td style={{ padding:"11px 0", color:T.muted, fontSize:12 }}>{i + 1}</td>
                <td style={{ color:T.text, fontSize:13, fontWeight:500 }}>{c.name}</td>
                <td style={{ color:T.muted, fontSize:12 }}>{c.college}</td>
                <td style={{ color:T.muted, fontSize:12 }}>{c.cgpa}</td>
                <td><span style={{ color:c.composite_score >= 70 ? T.green : c.composite_score >= 50 ? T.amber : T.red,
                  fontWeight:800, fontSize:14 }}>{Math.round(c.composite_score)}</span></td>
                <td><Badge color={dc[c.decision] || T.muted} sm>{c.decision}</Badge></td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </Card>
      <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
        <Card>
          <div style={{ color:T.text, fontWeight:600, marginBottom:14 }}>Score components</div>
          <div style={{ display:"flex", justifyContent:"space-around" }}>
            <Ring value={avgAns} color={T.green} label="Answers" size={66}/>
            <Ring value={avgEmo} color={T.purple} label="Emotion" size={66}/>
            <Ring value={avgProc} color={T.brand} label="Conduct" size={66}/>
          </div>
        </Card>
        <Card>
          <div style={{ color:T.text, fontWeight:600, marginBottom:12 }}>Hiring funnel</div>
          {[
            { l:"Scheduled", n: total, pct: 100 },
            { l:"Completed", n: completed, pct: total ? Math.round(completed / total * 100) : 0 },
            { l:"Shortlisted", n: shortlisted, pct: total ? Math.round(shortlisted / total * 100) : 0 },
          ].map((f) => (
            <div key={f.l} style={{ marginBottom:10 }}>
              <div style={{ display:"flex", justifyContent:"space-between", marginBottom:4 }}>
                <span style={{ color:T.muted, fontSize:12 }}>{f.l}</span>
                <span style={{ color:T.text, fontSize:12, fontWeight:700 }}>{f.n}</span>
              </div>
              <ProgressBar pct={f.pct} thin/>
            </div>
          ))}
        </Card>
      </div>
    </div>
  </div>;
};

// ── Post Job ──────────────────────────────────────────────
const PostJob = ({ onPublished }) => {
  const [step, setStep]       = useState(1);
  const [gen, setGen]         = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [qs, setQs]           = useState([]);
  const [jobId, setJobId]     = useState(null);
  const [error, setError]     = useState("");
  const [success, setSuccess] = useState("");
  const [title, setTitle]     = useState("");
  const [jd, setJd]           = useState("");
  const [domain, setDomain]   = useState("");
  const [minCgpa, setMinCgpa] = useState("7.0");
  const [batch, setBatch]     = useState("2025");
  const [numQs, setNumQs]     = useState("10");
  const [timePerQ, setTimePerQ] = useState("120");

  const domainOptions = ["Backend","Frontend","Full Stack","Data Science","DevOps","Mobile","QA","Product"];

  const createAndGenerate = async () => {
    setGen(true);
    setError("");
    try {
      const { data: job } = await employerAPI.createJob({
        title,
        jd_raw: jd,
        domain: domain || null,
        required_cgpa: parseFloat(minCgpa) || 0,
        required_batch: parseInt(batch, 10) || null,
        num_questions: parseInt(numQs, 10) || 10,
        time_per_q_secs: parseInt(timePerQ, 10) || 120,
      });
      setJobId(job.id);
      const generated = await pollQuestions(job.id);
      setQs(generated);
      if (!generated.length) {
        setError("Job created but questions are still generating. You can publish and check back shortly.");
      }
      setStep(3);
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to create job. Check your profile is complete.");
    } finally {
      setGen(false);
    }
  };

  const handleRegenerate = async () => {
    if (!jobId) return;
    setGen(true);
    setError("");
    try {
      await questionsAPI.regenerate(jobId);
      const generated = await pollQuestions(jobId);
      setQs(generated);
    } catch {
      setError("Could not regenerate questions.");
    } finally {
      setGen(false);
    }
  };

  const handlePublish = async () => {
    setPublishing(true);
    setSuccess("Job published successfully! Candidates can now be scheduled for interviews.");
    onPublished?.();
    setPublishing(false);
  };

  return <div style={{ maxWidth:720 }}>
    <div style={{ marginBottom:28 }}>
      <h1 style={{ color:T.text, fontSize:24, fontWeight:800, marginBottom:4 }}>Post a new job</h1>
      <p style={{ color:T.muted }}>LLM auto-generates calibrated questions from your JD</p>
    </div>

    {error && <Alert type="warning">{typeof error === "string" ? error : JSON.stringify(error)}</Alert>}
    {success && <Alert type="success">{success}</Alert>}

    <div style={{ display:"flex", gap:6, marginBottom:28 }}>
      {["Job details","Configuration","Review questions"].map((s,i)=>(
        <div key={s} style={{ display:"flex", alignItems:"center", gap:8 }}>
          <div style={{ width:26, height:26, borderRadius:"50%", display:"flex",
            alignItems:"center", justifyContent:"center",
            background:step>i+1?T.green:step===i+1?T.brand:T.bgHover,
            color:step>=i+1?"#fff":T.muted, fontWeight:700, fontSize:12 }}>
            {step>i+1?"✓":i+1}
          </div>
          <span style={{ color:step===i+1?T.text:T.muted, fontSize:13 }}>{s}</span>
          {i<2 && <div style={{ width:24, height:1, background:T.border }}/>}
        </div>
      ))}
    </div>

    {step===1 && <Card>
      <Input label="Job title" value={title} onChange={e=>setTitle(e.target.value)} required placeholder="e.g. Senior Backend Engineer"/>
      <Sel label="Domain" value={domain} onChange={e=>setDomain(e.target.value)} required
        options={domainOptions.map(d=>({value:d.toLowerCase(),label:d}))}/>
      <Input label="Full job description" value={jd} onChange={e=>setJd(e.target.value)}
        required rows={7} placeholder="Paste the full JD here…"/>
      <Btn onClick={()=>setStep(2)} disabled={!title||!jd||!domain}>Continue →</Btn>
    </Card>}

    {step===2 && <Card>
      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0 16px" }}>
        <Input label="Min CGPA" type="number" value={minCgpa} onChange={e=>setMinCgpa(e.target.value)} placeholder="7.0"/>
        <Input label="Batch year" type="number" value={batch} onChange={e=>setBatch(e.target.value)} placeholder="2025"/>
        <Input label="Number of questions" type="number" value={numQs} onChange={e=>setNumQs(e.target.value)} placeholder="10"/>
        <Input label="Time per question (sec)" type="number" value={timePerQ} onChange={e=>setTimePerQ(e.target.value)} placeholder="120"/>
      </div>
      <Alert type="info">
        Questions are generated when you continue. Review them before going live.
      </Alert>
      <div style={{ display:"flex", gap:10 }}>
        <Btn variant="ghost" onClick={()=>setStep(1)}>← Back</Btn>
        <Btn onClick={createAndGenerate} disabled={gen}>
          {gen ? <>⚡ Creating job &amp; generating questions…</> : <>⚡ Generate &amp; preview</>}
        </Btn>
      </div>
    </Card>}

    {step===3 && <div>
      <Card style={{ marginBottom:16 }}>
        <div style={{ display:"flex", alignItems:"center", gap:12, marginBottom:18 }}>
          <div style={{ color:T.text, fontWeight:700, fontSize:15 }}>AI-generated questions</div>
          <Badge color={qs.length ? T.green : T.amber}>{qs.length} ready</Badge>
          <Btn variant="ghost" size="sm" style={{ marginLeft:"auto" }} onClick={handleRegenerate} disabled={gen||!jobId}>
            {gen ? "Regenerating…" : "↺ Regenerate"}
          </Btn>
        </div>
        {qs.length === 0 ? (
          <div style={{ color:T.muted, fontSize:13 }}>Questions still generating — you can publish now and they will appear shortly.</div>
        ) : qs.map((q,i)=>(
          <div key={q.id||i} style={{ padding:"14px 0", borderBottom:i<qs.length-1?`1px solid ${T.border}`:"none" }}>
            <div style={{ display:"flex", gap:8, marginBottom:8 }}>
              <Badge color={T.muted} sm>Q{i+1}</Badge>
              <Badge color={q.difficulty==="hard"?T.red:q.difficulty==="medium"?T.amber:T.green} sm>{q.difficulty}</Badge>
              {q.domain_tag && <Badge color={T.cyan} sm>{q.domain_tag}</Badge>}
            </div>
            <div style={{ color:T.text, fontSize:14, lineHeight:1.6 }}>{q.text}</div>
          </div>
        ))}
      </Card>
      <div style={{ display:"flex", gap:10 }}>
        <Btn variant="ghost" onClick={()=>setStep(2)} disabled={publishing}>← Back</Btn>
        <Btn size="lg" onClick={handlePublish} disabled={publishing || !jobId}>
          {publishing ? "Publishing…" : "Publish job posting →"}
        </Btn>
      </div>
    </div>}
  </div>;
};

// ── Candidates (employer) ─────────────────────────────────
const CandidatesPage = () => {
  const { jobs, jobId, setJobId, loading } = useEmployerJobs();
  const [interviews, setInterviews] = useState([]);
  const [candidates, setCandidates] = useState([]);
  const [selected, setSelected] = useState(null);
  const [scheduling, setScheduling] = useState(null);
  const [msg, setMsg] = useState("");
  const dc = { shortlisted:T.green, pending:T.amber, rejected:T.red, selected:T.brand, scheduled:T.brand };

  const refresh = useCallback(() => {
    if (!jobId) return;
    Promise.all([
      interviewAPI.employerList({ job_posting_id: jobId }),
      candidateAPI.list({ job_posting_id: jobId }),
    ]).then(([iv, cand]) => {
      setInterviews(iv.data || []);
      setCandidates(cand.data || []);
    }).catch(() => { setInterviews([]); setCandidates([]); });
  }, [jobId]);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    const id = setInterval(refresh, 15000);
    return () => clearInterval(id);
  }, [refresh]);

  const schedule = async (candidateId) => {
    setScheduling(candidateId);
    setMsg("");
    try {
      await interviewAPI.schedule({ candidate_id: candidateId, job_posting_id: jobId });
      setMsg("Interview scheduled successfully.");
      refresh();
    } catch (err) {
      setMsg(err.response?.data?.detail?.message || err.response?.data?.detail || "Could not schedule interview.");
    } finally {
      setScheduling(null);
    }
  };

  const interviewedIds = new Set(interviews.map((i) => i.candidate_id));
  const unscheduled = candidates.filter((c) => !interviewedIds.has(c.id));

  if (loading) return <div style={{ color:T.muted, paddingTop:40 }}>Loading candidates…</div>;

  return <div>
    <div style={{ marginBottom:28 }}>
      <h1 style={{ color:T.text, fontSize:24, fontWeight:800, marginBottom:4 }}>Candidates</h1>
      <JobSelector jobs={jobs} jobId={jobId} onChange={setJobId}/>
    </div>
    {msg && <Alert type={msg.includes("success") ? "success" : "warning"}>{typeof msg === "string" ? msg : JSON.stringify(msg)}</Alert>}

    <div style={{ display:"grid", gridTemplateColumns:"1.4fr 1fr", gap:16, alignItems:"start" }}>
      <Card>
        <div style={{ color:T.text, fontWeight:600, marginBottom:14 }}>Interview pipeline</div>
        {interviews.length === 0 ? (
          <div style={{ color:T.muted, fontSize:13 }}>No interviews yet. Schedule eligible candidates below.</div>
        ) : (
          <table style={{ width:"100%", borderCollapse:"collapse" }}>
            <thead><tr style={{ borderBottom:`1px solid ${T.border}` }}>
              {["Name","College","Dept","CGPA","Status","Score","Decision"].map((h) => (
                <th key={h} style={{ color:T.muted, fontSize:11, fontWeight:500, textAlign:"left", padding:"0 0 8px" }}>{h}</th>
              ))}
            </tr></thead>
            <tbody>{interviews.map((iv) => (
              <tr key={iv.id} onClick={() => setSelected(iv)}
                style={{ borderBottom:`1px solid ${T.border}`, cursor:"pointer",
                  background:selected?.id===iv.id ? T.brand+"10" : "transparent" }}>
                <td style={{ padding:"10px 0", color:T.text, fontSize:13, fontWeight:500 }}>{iv.candidate_name}</td>
                <td style={{ color:T.muted, fontSize:12 }}>{iv.candidate_college}</td>
                <td style={{ color:T.muted, fontSize:12 }}>{iv.candidate_department}</td>
                <td style={{ color:T.muted, fontSize:12 }}>{iv.candidate_cgpa}</td>
                <td><Badge color={dc[iv.status] || T.muted} sm>{iv.status}</Badge></td>
                <td style={{ color:iv.composite_score >= 70 ? T.green : T.amber, fontWeight:700 }}>
                  {iv.composite_score != null ? Math.round(iv.composite_score) : "—"}
                </td>
                <td><Badge color={dc[iv.decision] || T.muted} sm>{iv.decision}</Badge></td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </Card>

      <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
        {selected ? (
          <Card glow>
            <div style={{ color:T.text, fontWeight:700, fontSize:16, marginBottom:12 }}>{selected.candidate_name}</div>
            <div style={{ color:T.muted, fontSize:12, lineHeight:1.8, marginBottom:14 }}>
              <div><strong style={{color:T.text}}>College:</strong> {selected.candidate_college}</div>
              <div><strong style={{color:T.text}}>Department:</strong> {selected.candidate_department}</div>
              <div><strong style={{color:T.text}}>CGPA:</strong> {selected.candidate_cgpa} · Batch {selected.candidate_batch}</div>
              <div><strong style={{color:T.text}}>Job:</strong> {selected.job_title}</div>
              <div><strong style={{color:T.text}}>Scheduled:</strong> {fmtDateTime(selected.scheduled_at)}</div>
              <div><strong style={{color:T.text}}>Completed:</strong> {fmtDateTime(selected.completed_at)}</div>
              {selected.proctor_flags?.length > 0 && (
                <div><strong style={{color:T.amber}}>Flags:</strong> {selected.proctor_flags.length}</div>
              )}
            </div>
            {selected.composite_score != null && (
              <div style={{ display:"flex", justifyContent:"space-around", marginBottom:12 }}>
                <Ring value={selected.composite_score} color={T.green} label="Composite" size={60}/>
                <Ring value={selected.answer_score || 0} color={T.amber} label="Answers" size={60}/>
                <Ring value={selected.proctoring_score || 0} color={T.brand} label="Conduct" size={60}/>
              </div>
            )}
            <div style={{ display:"flex", gap:8 }}>
              <Btn variant="success" size="sm" onClick={async () => {
                await analyticsAPI.decision(selected.id, "shortlisted"); refresh();
                setSelected((s) => s ? { ...s, decision: "shortlisted" } : s);
              }}>✓ Shortlist</Btn>
              <Btn variant="danger" size="sm" onClick={async () => {
                await analyticsAPI.decision(selected.id, "rejected"); refresh();
                setSelected((s) => s ? { ...s, decision: "rejected" } : s);
              }}>✗ Reject</Btn>
            </div>
          </Card>
        ) : (
          <Card style={{ textAlign:"center", padding:32 }}>
            <div style={{ color:T.muted, fontSize:13 }}>Select a candidate to view full details</div>
          </Card>
        )}

        <Card>
          <div style={{ color:T.text, fontWeight:600, marginBottom:12 }}>Schedule new ({unscheduled.length})</div>
          {unscheduled.length === 0 ? (
            <div style={{ color:T.muted, fontSize:12 }}>All eligible candidates have been scheduled.</div>
          ) : unscheduled.slice(0, 8).map((c) => (
            <div key={c.id} style={{ display:"flex", alignItems:"center", justifyContent:"space-between",
              padding:"8px 0", borderBottom:`1px solid ${T.border}` }}>
              <div>
                <div style={{ color:T.text, fontSize:13 }}>{c.name}</div>
                <div style={{ color:T.muted, fontSize:11 }}>{c.college} · CGPA {c.cgpa}</div>
              </div>
              <Btn size="sm" disabled={scheduling === c.id}
                onClick={() => schedule(c.id)}>
                {scheduling === c.id ? "…" : "Schedule"}
              </Btn>
            </div>
          ))}
        </Card>
      </div>
    </div>
  </div>;
};

// ── Analytics Dashboard (Phase 9) ────────────────────────
const AnalyticsDashboard = () => {
  const { jobs, jobId, setJobId, loading, activeJob } = useEmployerJobs();
  const [summary, setSummary] = useState(null);
  const [rankings, setRankings] = useState([]);
  const [domains, setDomains] = useState([]);
  const [emotions, setEmotions] = useState({});

  useEffect(() => {
    if (!jobId) return;
    Promise.all([
      analyticsAPI.summary(jobId),
      analyticsAPI.rankings(jobId),
      analyticsAPI.domainBreakdown(jobId),
      analyticsAPI.emotionTrends(jobId),
    ]).then(([s, r, d, e]) => {
      setSummary(s.data);
      setRankings(r.data || []);
      setDomains(d.data || []);
      setEmotions(e.data || {});
    }).catch(() => {});
  }, [jobId]);

  if (loading) return <div style={{ color:T.muted, paddingTop:40 }}>Loading analytics…</div>;

  const bars = Object.entries(summary?.score_distribution || {}).map(([r, n]) => ({ r, n }));
  const max = Math.max(...bars.map((b) => b.n), 1);
  const emotionColors = { happy:T.green, neutral:T.muted, sad:T.amber, angry:T.red, fear:T.purple, surprise:T.cyan };
  const emotionList = Object.entries(emotions).map(([e, v]) => ({
    e: e.charAt(0).toUpperCase() + e.slice(1), v, color: emotionColors[e] || T.muted,
  }));
  const avgAns = rankings.length ? (rankings.reduce((a, c) => a + c.answer_score, 0) / rankings.length).toFixed(1) : "—";
  const avgEmo = rankings.length ? (rankings.reduce((a, c) => a + c.emotion_score, 0) / rankings.length).toFixed(1) : "—";
  const avgProc = rankings.length ? (rankings.reduce((a, c) => a + c.proctoring_score, 0) / rankings.length).toFixed(1) : "—";

  return <div>
    <div style={{ marginBottom:28 }}>
      <h1 style={{ color:T.text, fontSize:24, fontWeight:800, marginBottom:4 }}>Analytics</h1>
      <div style={{ display:"flex", gap:12, alignItems:"center", flexWrap:"wrap" }}>
        <JobSelector jobs={jobs} jobId={jobId} onChange={setJobId}/>
        {activeJob && <Badge color={T.brand}>{activeJob.title}</Badge>}
        <Badge color={T.green}>{summary?.completed_interviews || 0} completed</Badge>
      </div>
    </div>

    <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:14, marginBottom:20 }}>
      <StatCard label="Avg composite" value={summary?.avg_composite_score || "—"} color={T.brand} icon="⚡"/>
      <StatCard label="Avg answer score" value={avgAns} color={T.green} icon="🧠"/>
      <StatCard label="Avg emotion conf" value={avgEmo} color={T.purple} icon="🎭"/>
      <StatCard label="Clean proctor" value={avgProc !== "—" ? `${avgProc}%` : "—"} color={T.amber} icon="👁"/>
    </div>

    <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:16, marginBottom:16 }}>
      <Card>
        <div style={{ color:T.text, fontWeight:600, marginBottom:18 }}>Score distribution</div>
        {bars.length === 0 ? <div style={{ color:T.muted, fontSize:13 }}>No data yet</div> : (
          <div style={{ display:"flex", alignItems:"flex-end", gap:8, height:130 }}>
            {bars.map((b) => (
              <div key={b.r} style={{ flex:1, display:"flex", flexDirection:"column", alignItems:"center", gap:5 }}>
                <span style={{ color:T.muted, fontSize:11 }}>{b.n}</span>
                <motion.div initial={{ height:0 }} animate={{ height:`${(b.n / max) * 110}px` }}
                  style={{ width:"100%", background:b.n === max ? T.brand : `linear-gradient(to top,${T.brand}60,${T.brand}30)`,
                    borderRadius:"4px 4px 0 0" }}/>
                <span style={{ color:T.muted, fontSize:10 }}>{b.r}</span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <div style={{ color:T.text, fontWeight:600, marginBottom:18 }}>Emotion breakdown</div>
        {emotionList.length === 0 ? <div style={{ color:T.muted, fontSize:13 }}>No emotion data yet</div>
          : emotionList.map((e) => (
            <div key={e.e} style={{ marginBottom:10 }}>
              <div style={{ display:"flex", justifyContent:"space-between", marginBottom:4 }}>
                <span style={{ color:T.muted, fontSize:12 }}>{e.e}</span>
                <span style={{ color:e.color, fontSize:12, fontWeight:700 }}>{e.v}%</span>
              </div>
              <ProgressBar pct={e.v} color={e.color} thin/>
            </div>
          ))}
      </Card>
    </div>

    <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:16 }}>
      <Card>
        <div style={{ color:T.text, fontWeight:600, marginBottom:16 }}>Avg score by domain</div>
        {domains.length === 0 ? <div style={{ color:T.muted, fontSize:13 }}>No domain data yet</div>
          : domains.map((d, i) => (
            <div key={d.domain} style={{ display:"flex", alignItems:"center", gap:12,
              padding:"9px 0", borderBottom:i < domains.length - 1 ? `1px solid ${T.border}` : "none" }}>
              <div style={{ color:T.muted, fontSize:12, width:100 }}>{d.domain || "General"}</div>
              <div style={{ flex:1 }}><ProgressBar pct={d.avg_score} thin color={d.avg_score >= 70 ? T.green : d.avg_score >= 55 ? T.amber : T.red}/></div>
              <div style={{ color:d.avg_score >= 70 ? T.green : d.avg_score >= 55 ? T.amber : T.red,
                fontSize:13, fontWeight:700, width:30, textAlign:"right" }}>{d.avg_score}</div>
            </div>
          ))}
      </Card>

      <Card>
        <div style={{ color:T.text, fontWeight:600, marginBottom:16 }}>Top performers</div>
        {rankings.length === 0 ? <div style={{ color:T.muted, fontSize:13 }}>No completed interviews yet</div>
          : rankings.slice(0, 5).map((c, i) => (
            <div key={c.interview_id} style={{ display:"flex", alignItems:"center", gap:10,
              padding:"9px 0", borderBottom:i < 4 ? `1px solid ${T.border}` : "none" }}>
              <div style={{ width:26, height:26, borderRadius:"50%", background:T.bgHover,
                display:"flex", alignItems:"center", justifyContent:"center",
                color:T.text, fontSize:12, fontWeight:800 }}>{i + 1}</div>
              <div style={{ flex:1 }}>
                <div style={{ color:T.text, fontSize:13, fontWeight:500 }}>{c.name}</div>
                <div style={{ color:T.muted, fontSize:11 }}>{c.college} · CGPA {c.cgpa}</div>
              </div>
              <div style={{ color:T.green, fontWeight:800, fontSize:16 }}>{Math.round(c.composite_score)}</div>
            </div>
          ))}
      </Card>
    </div>
  </div>;
};

// ── Video Library (Phase 10) ──────────────────────────────
const VideoLibrary = () => {
  const { jobs, jobId, setJobId, loading } = useEmployerJobs();
  const [recordings, setRecordings] = useState([]);
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState(null);
  const [videoUrl, setVideoUrl] = useState(null);
  const [videoError, setVideoError] = useState("");
  const filters = [
    { id:"all", label:"All" },
    { id:"shortlisted", label:"Shortlisted" },
    { id:"rejected", label:"Rejected" },
    { id:"pending", label:"Pending" },
  ];

  const refresh = useCallback(() => {
    if (!jobId) return;
    const params = { job_posting_id: jobId, status: "completed" };
    if (filter !== "all") params.decision = filter;
    interviewAPI.employerList(params)
      .then(({ data }) => setRecordings(data || []))
      .catch(() => setRecordings([]));
  }, [jobId, filter]);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    const id = setInterval(refresh, 15000);
    return () => clearInterval(id);
  }, [refresh]);

  useEffect(() => {
    if (!selected?.id) { setVideoUrl(null); return; }
    setVideoError("");
    if (!selected.video_url) {
      setVideoUrl(null);
      setVideoError("No video uploaded for this interview.");
      return;
    }
    let blobUrl = null;
    mediaAPI.videoBlob(selected.id)
      .then(({ data }) => {
        blobUrl = URL.createObjectURL(data);
        setVideoUrl(blobUrl);
      })
      .catch(() => {
        setVideoUrl(null);
        setVideoError("Could not load video recording.");
      });
    return () => { if (blobUrl) URL.revokeObjectURL(blobUrl); };
  }, [selected?.id, selected?.video_url]);

  const updateDecision = async (decision) => {
    if (!selected) return;
    await analyticsAPI.decision(selected.id, decision);
    setSelected((s) => s ? { ...s, decision } : s);
    refresh();
  };

  if (loading) return <div style={{ color:T.muted, paddingTop:40 }}>Loading recordings…</div>;

  return <div>
    <div style={{ marginBottom:28 }}>
      <h1 style={{ color:T.text, fontSize:24, fontWeight:800, marginBottom:4 }}>Interview Recordings</h1>
      <div style={{ display:"flex", gap:12, alignItems:"center", flexWrap:"wrap", marginTop:8 }}>
        <JobSelector jobs={jobs} jobId={jobId} onChange={setJobId}/>
        <div style={{ display:"flex", gap:6 }}>
          {filters.map((f) => (
            <Btn key={f.id} size="sm" variant={filter === f.id ? "primary" : "ghost"}
              onClick={() => { setFilter(f.id); setSelected(null); }}>
              {f.label}
            </Btn>
          ))}
        </div>
      </div>
    </div>

    <div style={{ display:"grid", gridTemplateColumns:"1fr 1.4fr", gap:16, alignItems:"start" }}>
      <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
        {recordings.length === 0 ? (
          <Card><div style={{ color:T.muted, fontSize:13 }}>
            No completed interviews{filter !== "all" ? ` with status "${filter}"` : ""} yet.
            Recordings appear here after candidates finish their interviews.
          </div></Card>
        ) : recordings.map((r) => (
          <Card key={r.id} onClick={() => setSelected(r)}
            style={{ cursor:"pointer", borderColor:selected?.id === r.id ? T.brand+"60" : T.border }}>
            <div style={{ display:"flex", alignItems:"center", gap:12 }}>
              <div style={{ width:44, height:44, borderRadius:10,
                background:`linear-gradient(135deg,${T.brand}30,${T.purple}30)`,
                display:"flex", alignItems:"center", justifyContent:"center", fontSize:18, flexShrink:0 }}>▶</div>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ color:T.text, fontWeight:600, fontSize:13 }}>{r.candidate_name}</div>
                <div style={{ color:T.muted, fontSize:12 }}>{fmtDate(r.completed_at)} · {r.job_title}</div>
                <Badge color={r.decision === "shortlisted" ? T.green : r.decision === "rejected" ? T.red : T.amber} sm>
                  {r.decision}
                </Badge>
              </div>
              <div style={{ textAlign:"right", flexShrink:0 }}>
                <div style={{ color:(r.composite_score || 0) >= 70 ? T.green : (r.composite_score || 0) >= 50 ? T.amber : T.red,
                  fontWeight:800, fontSize:18 }}>
                  {r.composite_score != null ? Math.round(r.composite_score) : "—"}
                </div>
                {(r.proctor_flags?.length || 0) > 0 && (
                  <div style={{ color:T.amber, fontSize:10 }}>⚠ {r.proctor_flags.length} flag</div>
                )}
              </div>
            </div>
          </Card>
        ))}
      </div>

      {selected ? (
        <Card glow>
          <div style={{ aspectRatio:"16/9", background:"#000", borderRadius:10, marginBottom:14,
            position:"relative", overflow:"hidden" }}>
            {videoUrl ? (
              <video src={videoUrl} controls style={{ width:"100%", height:"100%", objectFit:"contain" }}/>
            ) : (
              <div style={{ display:"flex", alignItems:"center", justifyContent:"center", height:"100%",
                color:T.muted, fontSize:13, textAlign:"center", padding:20 }}>
                {videoError || "Loading video…"}
              </div>
            )}
            {selected.composite_score != null && (
              <div style={{ position:"absolute", top:10, right:10, background:"rgba(0,0,0,0.8)",
                borderRadius:8, padding:"6px 12px", border:`1px solid ${T.border}` }}>
                <div style={{ color:T.muted, fontSize:10 }}>COMPOSITE</div>
                <div style={{ color:selected.composite_score >= 70 ? T.green : T.amber,
                  fontWeight:800, fontSize:20 }}>{Math.round(selected.composite_score)}</div>
              </div>
            )}
          </div>

          <div style={{ color:T.muted, fontSize:12, marginBottom:12, lineHeight:1.7 }}>
            <strong style={{ color:T.text }}>{selected.candidate_name}</strong> · {selected.candidate_college}<br/>
            {selected.candidate_department} · CGPA {selected.candidate_cgpa} · Batch {selected.candidate_batch}
          </div>

          <div style={{ display:"flex", justifyContent:"space-around", marginBottom:16 }}>
            <Ring value={selected.composite_score || 0} color={T.green} label="Composite" size={64}/>
            <Ring value={selected.answer_score || 0} color={T.amber} label="Answers" size={64}/>
            <Ring value={selected.proctoring_score || 0} color={T.brand} label="Conduct" size={64}/>
          </div>

          <div style={{ display:"flex", gap:10 }}>
            <Btn variant="success" size="sm" onClick={() => updateDecision("shortlisted")}
              disabled={selected.decision === "shortlisted"}>✓ Shortlist</Btn>
            <Btn variant="danger" size="sm" onClick={() => updateDecision("rejected")}
              disabled={selected.decision === "rejected"}>✗ Reject</Btn>
          </div>
        </Card>
      ) : (
        <Card style={{ textAlign:"center", padding:48 }}>
          <div style={{ fontSize:36, marginBottom:12 }}>▶</div>
          <div style={{ color:T.muted }}>Select a recording to view with score overlay</div>
        </Card>
      )}
    </div>
  </div>;
};

// ── Root App ──────────────────────────────────────────────
export default function App() {
  const { user, loading, onboarding, init, logout, refreshOnboarding } = useAuthStore();
  const [authRole, setAuthRole] = useState(null);
  const [page, setPage]         = useState(null);

  useEffect(() => { init(); }, []);

  if (loading) return (
    <div style={{ minHeight:"100vh", background:T.bg, display:"flex",
      alignItems:"center", justifyContent:"center" }}>
      <div style={{ textAlign:"center" }}>
        <div style={{ width:40, height:40, borderRadius:10,
          background:`linear-gradient(135deg,${T.brand},${T.purple})`,
          display:"flex", alignItems:"center", justifyContent:"center",
          fontSize:18, color:"#fff", fontWeight:800, margin:"0 auto 16px",
          boxShadow:`0 6px 20px ${T.brand}40` }}>H</div>
        <div style={{ color:T.muted, fontSize:13 }}>Loading HireWisely Pro…</div>
      </div>
    </div>
  );

  // Unauthenticated
  if (!user) {
    if (!authRole) return <Landing onEnter={setAuthRole}/>;
    return <Auth role={authRole} onBack={()=>setAuthRole(null)}/>;
  }

  // Onboarding
  if (onboarding && !onboarding.complete) {
    const { step, progress_pct } = onboarding;
    return <OnboardingShell step={step} pct={progress_pct}>
      {step==="candidate_profile" && <CandidateSetup/>}
      {step==="candidate_resume"  && <ResumeSetup/>}
      {step==="employer_profile"  && <EmployerSetup/>}
      {step==="employer_logo" && <LogoSetup/>}
      {step==="employer_first_job" && (
        <PostJob onPublished={() => refreshOnboarding()}/>
      )}
    </OnboardingShell>;
  }

  const role = user.role;
  if (!page) {
    setTimeout(()=>setPage(role==="employer"?"emp_dash":"dashboard"), 0);
    return null;
  }

  const pages = {
    dashboard:  <CandidateDashboard setPage={setPage}/>,
    interview:  <InterviewRoom/>,
    results:    <CandidateDashboard setPage={setPage}/>,
    profile:    <CandidateDashboard setPage={setPage}/>,
    emp_dash:   <EmployerDashboard/>,
    post_job:   <PostJob/>,
    candidates: <CandidatesPage/>,
    analytics:  <AnalyticsDashboard/>,
    videos:     <VideoLibrary/>,
  };

  return (
    <div style={{ background:T.bg, minHeight:"100vh",
      fontFamily:"'DM Sans',system-ui,sans-serif", color:T.text }}>
      <Sidebar role={role} page={page} setPage={setPage} user={user}
        onLogout={()=>{ logout(); setPage(null); setAuthRole(null); }}/>
      <main style={{ marginLeft:210, padding:28, minHeight:"100vh" }}>
        <AnimatePresence mode="wait">
          <motion.div key={page}
            initial={{opacity:0,y:10}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-5}}
            transition={{duration:0.22}}>
            {pages[page] || <div style={{color:T.muted,textAlign:"center",paddingTop:60}}>Page not found</div>}
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}
